extern crate std;

use super::*;
use core::sync::atomic::{AtomicU64, Ordering::Relaxed};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::{vec, IntoVal};
use tusd::{Tusd, TusdClient};

const U: i128 = 10_000_000;
const START: u64 = 1_800_000_000;
const HOLD: u64 = 120;
const DAY: u64 = 86_400;

struct T {
    e: Env,
    live: LiveClient<'static>,
    usd: TusdClient<'static>,
    key: SigningKey,
}

fn setup_with(reserve: i128, max_loss: i128) -> T {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().with_mut(|l| l.timestamp = START);
    let admin = Address::generate(&e);
    let usd_id = e.register(Tusd, (admin.clone(),));
    let key = SigningKey::from_bytes(&[7; 32]);
    let public = BytesN::from_array(&e, &key.verifying_key().to_bytes());
    let id = e.register(
        Live,
        (admin.clone(), admin.clone(), usd_id.clone(), public, 200i128, 100 * U, max_loss * U),
    );
    let usd = TusdClient::new(&e, &usd_id);
    usd.mint(&id, &(reserve * U));
    let t = T { live: LiveClient::new(&e, &id), usd, key, e };
    t.open("epl:1:home");
    t
}

fn setup(reserve: i128) -> T {
    setup_with(reserve, 1_000_000)
}

impl T {
    fn text(&self, s: &str) -> String {
        String::from_str(&self.e, s)
    }
    fn open(&self, key: &str) -> u64 {
        self.live.open(&self.text("Arsenal to beat Fulham"), &self.text(key), &HOLD, &(START + DAY))
    }
    fn user(&self) -> Address {
        let u = Address::generate(&self.e);
        self.usd.mint(&u, &(1_000 * U));
        u
    }
    fn now(&self) -> u64 {
        self.e.ledger().timestamp()
    }
    fn wait(&self, s: u64) {
        self.e.ledger().with_mut(|l| l.timestamp += s);
    }
    fn quote(&self, who: &Address, buy: bool, yes: bool, qty: i128, price: i128) -> Quote {
        static NONCE: AtomicU64 = AtomicU64::new(0);
        Quote {
            contract: self.live.address.clone(),
            who: who.clone(),
            id: 1,
            buy,
            yes,
            qty,
            price,
            round: self.live.bet(&1).round,
            until: self.now() + 10,
            nonce: NONCE.fetch_add(1, Relaxed),
        }
    }
    fn sign(&self, q: &Quote) -> BytesN<64> {
        self.sign_with(&self.key, q)
    }
    fn sign_with(&self, key: &SigningKey, q: &Quote) -> BytesN<64> {
        let bytes: std::vec::Vec<u8> = q.clone().to_xdr(&self.e).iter().collect();
        BytesN::from_array(&self.e, &key.sign(&bytes).to_bytes())
    }
    fn pause(&self) {
        assert_eq!(self.live.pause(&vec![&self.e, 1]), 1);
    }
    fn resume(&self) {
        assert_eq!(self.live.resume(&vec![&self.e, 1]), 1);
    }
    fn call(&self, outcome: Outcome) {
        assert_eq!(self.live.call(&vec![&self.e, (1, outcome)]), 1);
    }
    fn due(&self, people: &[&Address]) -> Vec<(u64, Address)> {
        Vec::from_iter(&self.e, people.iter().map(|who| (1, (*who).clone())))
    }
    fn pay(&self, who: &Address) -> i128 {
        self.live.pay(&self.due(&[who]))
    }
    fn buy(&self, who: &Address, yes: bool, amount: i128, price: i128) -> i128 {
        let q = self.quote(who, true, yes, amount, price);
        self.live.buy(&q, &self.sign(&q))
    }
    fn sell(&self, who: &Address, yes: bool, shares: i128, price: i128) -> i128 {
        let q = self.quote(who, false, yes, shares, price);
        self.live.sell(&q, &self.sign(&q))
    }
}

macro_rules! refused {
    ($call:expr, $err:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $err.into())
    };
}

// ---------- prices ----------

#[test]
fn trades_at_the_signed_price_before_and_during_the_match() {
    let t = setup(5_000);
    let u = t.user();
    assert_eq!(t.buy(&u, true, 10 * U, 5_000), 196 * U / 10);
    t.wait(5_400); // well past kick-off, now 80%
    assert_eq!(t.sell(&u, true, 196 * U / 10, 8_000), 153_664_000); // 15.68 less 2%
    let sold_out = Holding { spent: 10 * U, received: 153_664_000, ..Holding::default() };
    assert_eq!(t.live.holding(&1, &u), sold_out);
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn a_pause_cancels_older_prices_for_buying_and_selling() {
    let t = setup(5_000);
    let u = t.user();
    let shares = t.buy(&u, true, 20 * U, 5_200);
    let (b, s) = (t.quote(&u, true, true, 10 * U, 3_000), t.quote(&u, false, true, shares, 5_800));
    let (bs, ss) = (t.sign(&b), t.sign(&s));
    t.pause();
    refused!(t.live.try_buy(&b, &bs), Error::Closed);
    refused!(t.live.try_sell(&s, &ss), Error::Closed);
    t.resume();
    refused!(t.live.try_buy(&b, &bs), Error::PriceCancelled);
    refused!(t.live.try_sell(&s, &ss), Error::PriceCancelled);
}

#[test]
fn a_price_signed_during_a_pause_never_works() {
    let t = setup(5_000);
    let u = t.user();
    t.pause();
    let q = t.quote(&u, true, true, 10 * U, 3_000);
    t.resume();
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::PriceCancelled);
}

#[test]
fn expired_and_long_lived_prices_are_refused() {
    let t = setup(5_000);
    let u = t.user();
    let q = t.quote(&u, true, true, 10 * U, 3_000);
    let mut long = t.quote(&u, true, true, 10 * U, 3_000);
    long.until = t.now() + MAX_LIFE + 1;
    refused!(t.live.try_buy(&long, &t.sign(&long)), Error::PriceExpired);
    t.wait(11);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::PriceExpired);
}

#[test]
fn changing_anything_in_a_signed_price_breaks_it() {
    let t = setup(5_000);
    let u = t.user();
    let q = t.quote(&u, true, true, 10 * U, 6_000);
    let sig = t.sign(&q);
    let tries = [
        Quote { price: 1_000, ..q.clone() },
        Quote { who: t.user(), ..q.clone() },
        Quote { qty: 90 * U, ..q.clone() },
        Quote { yes: false, ..q.clone() },
        Quote { until: q.until + 5, ..q.clone() },
    ];
    for bad in tries {
        assert!(t.live.try_buy(&bad, &sig).is_err());
    }
    assert_eq!(t.usd.balance(&u), 1_000 * U);
}

#[test]
fn a_price_works_once_and_only_for_its_own_action_and_contract() {
    let t = setup(5_000);
    let u = t.user();
    let q = t.quote(&u, true, true, 10 * U, 5_000);
    let sig = t.sign(&q);
    refused!(t.live.try_sell(&q, &sig), Error::BadInput);
    t.live.buy(&q, &sig);
    refused!(t.live.try_buy(&q, &sig), Error::PriceUsed);
    assert_eq!(t.usd.balance(&u), 990 * U);
    let other = Quote { contract: Address::generate(&t.e), ..t.quote(&u, true, true, U, 5_000) };
    refused!(t.live.try_buy(&other, &t.sign(&other)), Error::BadInput);
}

#[test]
fn a_swapped_key_stops_old_prices_at_once() {
    let t = setup(5_000);
    let u = t.user();
    let q = t.quote(&u, true, true, 10 * U, 5_000);
    let old = t.sign(&q);
    let new = SigningKey::from_bytes(&[9; 32]);
    let public = BytesN::from_array(&t.e, &new.verifying_key().to_bytes());
    t.live.set_keys(&t.live.settings().operator, &public);
    assert!(t.live.try_buy(&q, &old).is_err());
    t.live.buy(&q, &t.sign_with(&new, &q));
}

/// The price server (web/server/__tests__/live.test.ts) must produce exactly
/// these bytes, or every bet would be refused.
#[test]
fn signed_bytes_match_the_price_server() {
    let e = Env::default();
    let q = Quote {
        contract: Address::from_str(&e, "CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R"),
        who: Address::from_str(&e, "GACRFYLZHWJLHAOIIFUV5OWNTNK5SHP4YRAZQ7UIK4Z6Q64EWXUR3IQ6"),
        id: 9_007_199_254_740_993,
        buy: true,
        yes: false,
        qty: 100_000_000,
        price: 6_400,
        round: 3,
        until: 1_800_000_010,
        nonce: 18_446_744_073_709_551_615,
    };
    let bytes: std::vec::Vec<u8> = q.to_xdr(&e).iter().collect();
    let hex: std::string::String = bytes.iter().map(|b| std::format!("{b:02x}")).collect();
    assert_eq!(hex, include_str!("../quote.hex").trim());
}

// ---------- money ----------

#[test]
fn never_promises_more_than_the_reserve_holds() {
    let t = setup(50);
    let u = t.user();
    let q = t.quote(&u, true, true, 100 * U, 1_000);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::ReserveFull);
    assert_eq!(t.usd.balance(&u), 1_000 * U);
    t.buy(&u, true, 5 * U, 1_000);
    refused!(t.live.try_withdraw(&(40 * U)), Error::ReserveFull);
    t.live.withdraw(&(5 * U));
}

#[test]
fn one_bet_cannot_use_up_the_reserve() {
    let t = setup_with(5_000, 100);
    let u = t.user();
    t.buy(&u, true, 10 * U, 1_000); // wins 98, reserve risks 88
    let q = t.quote(&u, true, true, 10 * U, 1_000);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::LossLimit);
    t.buy(&u, false, 10 * U, 9_000); // the other side is still open
}

#[test]
fn bet_size_limit() {
    let t = setup(5_000);
    let u = t.user();
    let q = t.quote(&u, true, true, 100 * U + 1, 5_000);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::BetTooBig);
}

#[test]
fn selling_half_keeps_the_rest() {
    let t = setup(5_000);
    let u = t.user();
    let shares = t.buy(&u, true, 10 * U, 5_000);
    t.sell(&u, true, shares / 2, 6_000);
    let h = t.live.holding(&1, &u);
    assert_eq!((h.yes, h.cost_yes), (shares / 2, 5 * U));
    let q = t.quote(&u, false, true, shares, 6_000);
    refused!(t.live.try_sell(&q, &t.sign(&q)), Error::NotEnoughShares);
    t.call(Outcome::Yes);
    t.wait(HOLD);
    assert_eq!(t.pay(&u), shares / 2);
    assert_eq!(t.live.owed(), 0);
}

fn random_bets(seed: u64) {
    let t = setup(400);
    let users: std::vec::Vec<_> = (0..5).map(|_| t.user()).collect();
    let mut r = seed;
    let mut pick = |max: u64| {
        r = r.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (r >> 33) % max
    };
    let mut done = 0;
    for _ in 0..150 {
        let u = &users[pick(5) as usize];
        let yes = pick(2) == 0;
        let price = 100 + pick(9_801) as i128;
        let h = t.live.holding(&1, u);
        let held = if yes { h.yes } else { h.no };
        let ok = if pick(3) == 0 && held > 0 {
            let q = t.quote(u, false, yes, 1 + pick(held as u64) as i128, price);
            t.live.try_sell(&q, &t.sign(&q)).is_ok()
        } else {
            let q = t.quote(u, true, yes, 1 + pick(100 * U as u64) as i128, price);
            t.live.try_buy(&q, &t.sign(&q)).is_ok()
        };
        done += ok as u32;
        if pick(9) == 0 {
            t.pause();
            t.resume();
        }
        assert!(t.live.owed() <= t.usd.balance(&t.live.address));
    }
    assert!(done > 40, "only {done} trades went through");
    t.call([Outcome::Yes, Outcome::No, Outcome::Void][(seed % 3) as usize]);
    t.wait(HOLD);
    let all = t.live.holders(&1, &0, &50);
    t.live.pay(&Vec::from_iter(&t.e, all.iter().map(|who| (1, who))));
    for u in &users {
        let h = t.live.holding(&1, u);
        assert!(h.paid || (h.yes == 0 && h.no == 0));
        // The record matches the person's wallet to the last unit.
        assert_eq!(t.usd.balance(u), 1_000 * U - h.spent + h.received);
    }
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn random_bets_can_always_be_paid_a() {
    (0..6).for_each(random_bets);
}

#[test]
fn random_bets_can_always_be_paid_b() {
    (6..12).for_each(random_bets);
}

// ---------- results ----------

#[test]
fn settles_mid_match_and_pays_without_the_person() {
    let t = setup(5_000);
    let (u, v) = (t.user(), t.user());
    let shares = t.buy(&u, true, 10 * U, 5_000);
    t.buy(&v, false, 10 * U, 5_000);
    t.call(Outcome::Yes);
    let q = t.quote(&u, true, true, U, 5_000);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::Closed);
    t.wait(HOLD - 1);
    refused!(t.live.try_pay(&t.due(&[&u])), Error::NotReady);
    t.wait(1);
    assert_eq!(t.pay(&u), shares);
    assert_eq!(t.pay(&v), 0);
    assert_eq!(t.pay(&u), 0); // nobody is paid twice
    assert_eq!(t.usd.balance(&u), 990 * U + shares);
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn pays_many_people_at_once_and_nobody_twice() {
    let t = setup(5_000);
    let users: std::vec::Vec<_> = (0..12).map(|_| t.user()).collect();
    for (i, u) in users.iter().enumerate() {
        t.buy(u, i % 2 == 0, 10 * U, 5_000);
        t.buy(u, i % 2 == 0, 10 * U, 5_000); // buying again adds no second entry
    }
    t.sell(&users[0], true, t.live.holding(&1, &users[0]).yes, 5_000);
    t.buy(&users[0], true, 10 * U, 5_000); // out and back in: still listed once
    let everyone = t.live.holders(&1, &0, &50);
    assert_eq!((t.live.bet(&1).holders, everyone.len()), (12, 12));
    let due = Vec::from_iter(&t.e, everyone.iter().map(|who| (1, who)));
    refused!(t.live.try_pay(&due), Error::NotReady);
    t.call(Outcome::Yes);
    t.wait(HOLD);
    let shares = 196 * U / 10;
    assert_eq!(t.pay(&users[2]), 2 * shares); // paid alone first, so the group skips them
    t.e.set_auths(&[]); // nobody signs
    assert_eq!(t.live.pay(&due), shares + 4 * 2 * shares);
    assert_eq!(t.live.pay(&due), 0); // running it again pays nobody
    assert_eq!(t.usd.balance(&users[2]), 980 * U + 2 * shares);
    assert_eq!(t.usd.balance(&users[4]), 980 * U + 2 * shares);
    assert_eq!(t.usd.balance(&users[1]), 980 * U);
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn one_call_handles_every_bet_on_a_match() {
    let t = setup(5_000);
    let (two, three) = (t.open("epl:1:goals"), t.open("epl:1:corners"));
    let u = t.user();
    let mut q = t.quote(&u, true, false, 10 * U, 5_000);
    t.live.buy(&q, &t.sign(&q));
    q = Quote { id: two, nonce: u64::MAX, ..q };
    t.live.buy(&q, &t.sign(&q));

    let all = vec![&t.e, 1, two, three];
    assert_eq!(t.live.pause(&all), 3);
    assert_eq!(t.live.pause(&all), 0); // already paused: no price is cancelled again
    assert_eq!(t.live.bet(&two).round, 1);
    assert_eq!(t.live.resume(&vec![&t.e, two, three]), 2);

    assert_eq!(t.live.call(&vec![&t.e, (1, Outcome::Yes)]), 1);
    t.wait(60);
    assert_eq!(t.live.call(&vec![&t.e, (two, Outcome::No), (three, Outcome::Yes)]), 2);
    t.wait(60);
    // The first is final by now: calling it again changes nothing, the others still can.
    assert_eq!(t.live.call(&vec![&t.e, (1, Outcome::No), (three, Outcome::Void)]), 1);
    assert!(matches!(t.live.bet(&1).status, Status::Called(Outcome::Yes, _)));
    // One bet that is not final yet stops the whole payment, so nothing is half done.
    refused!(t.live.try_pay(&vec![&t.e, (1, u.clone()), (two, u.clone())]), Error::NotReady);
    t.wait(60);
    assert_eq!(t.live.pay(&vec![&t.e, (1, u.clone()), (two, u.clone())]), 196 * U / 10);
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn a_losing_bet_can_never_leave_the_record() {
    let t = setup(5_000);
    let (seller, loser, winner) = (t.user(), t.user(), t.user());
    let shares = t.buy(&seller, true, 10 * U, 5_000);
    t.buy(&loser, true, 10 * U, 5_000);
    t.buy(&winner, false, 10 * U, 5_000);
    let out = t.sell(&seller, true, shares, 100); // sold for 1 cent a share just before the end
    t.call(Outcome::No);
    t.wait(HOLD);
    let due = t.due(&[&seller, &loser, &winner, &winner]);
    assert_eq!(t.live.pay(&due), shares);
    assert_eq!(t.live.pay(&due), 0);
    let record = |who: &Address| {
        let h = t.live.holding(&1, who);
        (h.spent, h.received, h.paid, h.yes, h.no)
    };
    assert_eq!(record(&seller), (10 * U, out, false, 0, 0));
    assert_eq!(record(&loser), (10 * U, 0, true, shares, 0));
    assert_eq!(record(&winner), (10 * U, shares, true, 0, shares));
}

/// The server pays and calls in groups of these sizes (web/server/liveOps.ts).
/// They must fit in one transaction on Stellar, in the worst case: every
/// payment on another bet, to another person.
#[test]
fn a_full_group_fits_in_one_transaction() {
    const GROUP: u64 = 25;
    let t = setup(50_000);
    let mut due = vec![&t.e];
    for i in 0..GROUP {
        let id = if i == 0 { 1 } else { t.open(&std::format!("epl:1:goals-{i}")) };
        let u = t.user();
        let q = Quote { id, nonce: 1_000_000 + i, ..t.quote(&u, true, true, 10 * U, 5_000) };
        t.live.buy(&q, &t.sign(&q));
        due.push_back((id, u));
    }
    let fits = |what: &str| {
        let r = t.e.cost_estimate().resources();
        std::println!("{what}: {r:?}");
        // Network limits read on Dec 25, 2026, with a third kept free.
        assert!(r.write_entries <= 200 * 2 / 3, "{what} entries");
        assert!(r.write_bytes <= 132_096 * 2 / 3, "{what} bytes");
        assert!(r.contract_events_size_bytes <= 16_384 * 2 / 3, "{what} events");
    };
    t.live.call(&Vec::from_iter(&t.e, due.iter().map(|(id, _)| (id, Outcome::Yes))));
    fits("call");
    t.wait(HOLD);
    t.e.set_auths(&[]); // nobody signs a payout
    // Lifts only the cap on the test library's own debug recording. The
    // network's limits are checked below and by the library after the call.
    t.e.cost_estimate().budget().reset_unlimited();
    t.live.pay(&due);
    fits("pay");
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn a_cancelled_goal_can_be_corrected_then_locks() {
    let t = setup(5_000);
    let u = t.user();
    t.buy(&u, true, 10 * U, 5_000);
    t.call(Outcome::Yes);
    t.wait(60);
    t.call(Outcome::No);
    t.wait(60);
    refused!(t.live.try_pay(&t.due(&[&u])), Error::NotReady);
    t.wait(60);
    let late = vec![&t.e, (1, Outcome::Yes)];
    assert_eq!(t.live.call(&late), 0); // final: nothing changes any more
    assert_eq!(t.pay(&u), 0);
}

#[test]
fn calling_the_same_result_twice_delays_nobody() {
    let t = setup(5_000);
    let u = t.user();
    let shares = t.buy(&u, true, 10 * U, 5_000);
    t.call(Outcome::Yes);
    t.wait(HOLD - 1);
    assert_eq!(t.live.call(&vec![&t.e, (1, Outcome::Yes)]), 0);
    t.wait(1);
    assert_eq!(t.pay(&u), shares);
}

#[test]
fn a_doubtful_result_can_be_taken_back_until_it_is_final() {
    let t = setup(5_000);
    let u = t.user();
    let shares = t.buy(&u, true, 10 * U, 5_000);
    t.call(Outcome::No);
    t.wait(HOLD - 1);
    t.pause(); // the sources stopped agreeing
    t.wait(HOLD);
    refused!(t.live.try_pay(&t.due(&[&u])), Error::NotReady);
    t.call(Outcome::Yes);
    t.wait(HOLD);
    assert_eq!(t.live.pause(&vec![&t.e, 1]), 0); // final now
    assert_eq!(t.pay(&u), shares);
}

#[test]
fn a_called_off_match_refunds_exactly_what_is_left() {
    let t = setup(5_000);
    let u = t.user();
    t.buy(&u, true, 10 * U, 1_000);
    let no = t.buy(&u, false, 90 * U, 9_000);
    t.sell(&u, false, no, 9_000);
    t.call(Outcome::Void);
    t.wait(HOLD);
    assert_eq!(t.pay(&u), 10 * U);
    assert_eq!(t.live.owed(), 0);
}

#[test]
fn anyone_can_refund_when_nobody_calls_the_result() {
    let t = setup(5_000);
    let u = t.user();
    t.buy(&u, true, 10 * U, 2_500);
    refused!(t.live.try_refund_late(&1), Error::NotReady);
    t.pause(); // even a bet left paused can be refunded
    t.wait(DAY);
    t.e.set_auths(&[]); // nobody signs
    t.live.refund_late(&1);
    refused!(t.live.try_refund_late(&1), Error::Closed);
    t.wait(HOLD);
    assert_eq!(t.pay(&u), 10 * U);
    assert_eq!(t.usd.balance(&u), 1_000 * U);
}

#[test]
fn no_trades_after_the_refund_date() {
    let t = setup(5_000);
    let u = t.user();
    t.wait(DAY);
    let q = t.quote(&u, true, true, U, 5_000);
    refused!(t.live.try_buy(&q, &t.sign(&q)), Error::Closed);
}

// ---------- who may do what ----------

#[test]
fn only_the_right_people_can_run_it() {
    let t = setup(5_000);
    let stranger = t.user();
    t.e.set_auths(&[]);
    assert!(t.live.try_pause(&vec![&t.e, 1]).is_err());
    assert!(t.live.try_resume(&vec![&t.e, 1]).is_err());
    assert!(t.live.try_call(&vec![&t.e, (1, Outcome::Yes)]).is_err());
    assert!(t.live.try_withdraw(&U).is_err());
    assert!(t.live.try_open(&t.text("q"), &t.text("k"), &HOLD, &(START + DAY)).is_err());
    let cfg = t.live.settings();
    assert!(t.live.try_set_keys(&stranger, &cfg.price_key).is_err());
    // Signed by a stranger instead of the operator: still refused.
    let auth = MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &t.live.address,
            fn_name: "pause",
            args: (vec![&t.e, 1u64],).into_val(&t.e),
            sub_invokes: &[],
        },
    };
    assert!(t.live.mock_auths(&[auth]).try_pause(&vec![&t.e, 1]).is_err());
    // A signed price is useless without the person's own approval.
    let q = t.quote(&stranger, true, true, U, 5_000);
    assert!(t.live.try_buy(&q, &t.sign(&q)).is_err());
}

#[test]
fn opening_checks_and_listing() {
    let t = setup(5_000);
    let (q, k) = (t.text("q"), t.text("k"));
    let taken = t.text("epl:1:home");
    refused!(t.live.try_open(&q, &taken, &HOLD, &(START + DAY)), Error::AlreadyExists);
    refused!(t.live.try_open(&t.text(""), &k, &HOLD, &(START + DAY)), Error::BadInput);
    refused!(t.live.try_open(&q, &k, &(DAY + 1), &(START + DAY)), Error::BadInput);
    refused!(t.live.try_open(&q, &k, &HOLD, &START), Error::BadInput);
    refused!(t.live.try_bet(&2), Error::NotFound);
    assert_eq!(t.live.find(&k), 0);
    assert_eq!(t.open("k"), 2);
    assert_eq!((t.live.find(&taken), t.live.find(&k), t.live.count()), (1, 2, 2));
    let page = |start, limit| t.live.bets(&start, &limit).iter().map(|b| b.id).collect();
    let pages: [std::vec::Vec<u64>; 4] = [page(0, 50), page(1, 1), page(2, 50), page(3, 50)];
    assert_eq!(pages, [std::vec![1, 2], std::vec![1], std::vec![2], std::vec![]]);
}

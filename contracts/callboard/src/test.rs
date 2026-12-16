#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger},
    Env, String, Symbol, Vec, U256,
};
use tusd::{Tusd, TusdClient};

const U: i128 = 10_000_000; // 1 tUSD
const DEC14: i128 = 100_000_000_000_000; // 1 USD in Reflector units

// ---------- mock oracles ----------

#[contracttype]
enum MockKey {
    Price(u64),
    History,
}

#[contract]
pub struct MockReflector;

#[contractimpl]
impl MockReflector {
    pub fn set(e: Env, ts: u64, price: i128) {
        e.storage().instance().set(&MockKey::Price(ts), &price);
    }
    pub fn price(e: Env, _asset: oracle::Asset, timestamp: u64) -> Option<oracle::PriceData> {
        e.storage()
            .instance()
            .get::<_, i128>(&MockKey::Price(timestamp))
            .map(|price| oracle::PriceData { price, timestamp })
    }
    pub fn resolution(_e: Env) -> u32 {
        300
    }
}

#[contract]
pub struct MockRedStone;

#[contractimpl]
impl MockRedStone {
    pub fn set(e: Env, history: Vec<oracle::RsPriceData>) {
        e.storage().instance().set(&MockKey::History, &history);
    }
    pub fn read_price_history(e: Env, _feed_id: String, _limit: u32) -> Vec<oracle::RsPriceData> {
        e.storage().instance().get(&MockKey::History).unwrap()
    }
}

struct T {
    e: Env,
    cb: CallboardClient<'static>,
    token: TusdClient<'static>,
    refl: MockReflectorClient<'static>,
    rs: MockRedStoneClient<'static>,
    admin: Address,
    creator: Address,
}

fn setup() -> T {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().with_mut(|l| l.timestamp = 1_800_000_000);
    let admin = Address::generate(&e);
    let token_id = e.register(Tusd, (admin.clone(),));
    let refl_id = e.register(MockReflector, ());
    let rs_id = e.register(MockRedStone, ());
    let cb_id = e.register(Callboard, (admin.clone(), token_id.clone(), refl_id.clone(), rs_id.clone()));
    let token = TusdClient::new(&e, &token_id);
    let creator = Address::generate(&e);
    token.mint(&creator, &(10_000 * U));
    T {
        cb: CallboardClient::new(&e, &cb_id),
        token,
        refl: MockReflectorClient::new(&e, &refl_id),
        rs: MockRedStoneClient::new(&e, &rs_id),
        e,
        admin,
        creator,
    }
}

fn user(t: &T, amount: i128) -> Address {
    let u = Address::generate(&t.e);
    t.token.mint(&u, &amount);
    u
}

fn s(e: &Env, v: &str) -> String {
    String::from_str(e, v)
}

fn event_market(t: &T, close_in: u64) -> u64 {
    let now = t.e.ledger().timestamp();
    t.cb.create_market(
        &t.creator,
        &s(&t.e, "Will it rain in Lagos on Dec 25?"),
        &symbol_short!("World"),
        &s(&t.e, "YES if NiMet reports rain."),
        &s(&t.e, "https://nimet.gov.ng"),
        &s(&t.e, ""),
        &s(&t.e, ""),
        &(now + close_in),
        &Kind::Event,
        &(1_000 * U),
        &5_000,
    )
}

fn price_market(t: &T, close_in: u64, strike_usd: i128) -> u64 {
    let now = t.e.ledger().timestamp();
    t.cb.create_market(
        &t.creator,
        &s(&t.e, "BTC above strike at close?"),
        &symbol_short!("Crypto"),
        &s(&t.e, "Reflector BTC/USD at close."),
        &s(&t.e, "https://reflector.network"),
        &s(&t.e, ""),
        &s(&t.e, ""),
        &(now + close_in),
        &Kind::Price(PriceSpec { asset: Symbol::new(&t.e, "BTC"), strike: strike_usd * DEC14, above: true }),
        &(1_000 * U),
        &5_000,
    )
}

fn warp(t: &T, secs: u64) {
    t.e.ledger().with_mut(|l| l.timestamp += secs);
}

// ---------- tests ----------

#[test]
fn create_trade_and_creator_earns() {
    let t = setup();
    let id = event_market(&t, 3_600);
    assert_eq!(t.cb.market_count(), 1);
    assert_eq!(t.cb.price_yes(&id), 5_000);

    let alice = user(&t, 1_000 * U);
    let (q, _) = t.cb.quote_buy(&id, &true, &(100 * U));
    let shares = t.cb.buy(&alice, &id, &true, &(100 * U), &q);
    assert_eq!(shares, q);
    assert!(t.cb.price_yes(&id) > 5_000);

    // 2% fee: 1 tUSD to creator, 1 tUSD to protocol.
    assert_eq!(t.cb.creator_stats(&t.creator).claimable, U);
    assert_eq!(t.cb.protocol_fees(), U);

    let (qs, _) = t.cb.quote_sell(&id, &true, &shares);
    let out = t.cb.sell(&alice, &id, &true, &shares, &qs);
    assert_eq!(out, qs);
    assert!(out < 100 * U); // fees paid both ways
    assert_eq!(t.cb.position(&id, &alice), Position::default());

    let earned = t.cb.creator_stats(&t.creator).claimable;
    let before = t.token.balance(&t.creator);
    assert_eq!(t.cb.claim_creator_fees(&t.creator), earned);
    assert_eq!(t.token.balance(&t.creator), before + earned);
    assert!(t.cb.try_claim_creator_fees(&t.creator).is_err());
}

#[test]
fn slippage_and_closed_market_are_refused() {
    let t = setup();
    let id = event_market(&t, 3_600);
    let bob = user(&t, 1_000 * U);
    let (q, _) = t.cb.quote_buy(&id, &false, &(50 * U));
    assert_eq!(t.cb.try_buy(&bob, &id, &false, &(50 * U), &(q + 1)).unwrap_err().unwrap(), Error::Slippage.into());
    assert!(t.cb.try_sell(&bob, &id, &true, &U, &0).is_err()); // holds nothing
    warp(&t, 3_600);
    assert_eq!(t.cb.try_buy(&bob, &id, &true, &(10 * U), &0).unwrap_err().unwrap(), Error::MarketClosed.into());
}

#[test]
fn bad_inputs_are_refused() {
    let t = setup();
    let now = t.e.ledger().timestamp();
    let too_small = t.cb.try_create_market(
        &t.creator, &s(&t.e, "Q?"), &symbol_short!("World"), &s(&t.e, "r"), &s(&t.e, "src"), &s(&t.e, ""), &s(&t.e, ""),
        &(now + 3_600), &Kind::Event, &(10 * U), &5_000,
    );
    assert_eq!(too_small.unwrap_err().unwrap(), Error::SeedTooSmall.into());
    let bad_feed = t.cb.try_create_market(
        &t.creator, &s(&t.e, "Q?"), &symbol_short!("Crypto"), &s(&t.e, "r"), &s(&t.e, "src"), &s(&t.e, ""), &s(&t.e, ""),
        &(now + 3_600),
        &Kind::Price(PriceSpec { asset: Symbol::new(&t.e, "DOGE"), strike: DEC14, above: true }),
        &(1_000 * U), &5_000,
    );
    assert_eq!(bad_feed.unwrap_err().unwrap(), Error::UnknownFeed.into());
    let past = t.cb.try_create_market(
        &t.creator, &s(&t.e, "Q?"), &symbol_short!("World"), &s(&t.e, "r"), &s(&t.e, "src"), &s(&t.e, ""), &s(&t.e, ""),
        &(now + 10), &Kind::Event, &(1_000 * U), &5_000,
    );
    assert_eq!(past.unwrap_err().unwrap(), Error::BadInput.into());
}

#[test]
fn grouped_match_markets_keep_their_group() {
    let t = setup();
    let now = t.e.ledger().timestamp();
    let g = s(&t.e, "EPL|2026-12-20|Arsenal|Man Utd");
    let mut ids = std::vec::Vec::new();
    for (q, odds) in [("Arsenal win?", 4_200), ("Draw?", 2_700), ("Man Utd win?", 3_100)] {
        ids.push(t.cb.create_market(
            &t.creator, &s(&t.e, q), &symbol_short!("Sports"), &s(&t.e, "Full time result."), &s(&t.e, "src"),
            &g, &s(&t.e, "https://example.com/crest.png"), &(now + 3_600), &Kind::Event, &(300 * U), &odds,
        ));
    }
    for id in ids {
        assert_eq!(t.cb.get_market(&id).group, g);
    }
    let long = String::from_str(&t.e, &"x".repeat(200));
    let r = t.cb.try_create_market(
        &t.creator, &s(&t.e, "Q?"), &symbol_short!("Sports"), &s(&t.e, "r"), &s(&t.e, "src"),
        &long, &s(&t.e, ""), &(now + 3_600), &Kind::Event, &(300 * U), &5_000,
    );
    assert_eq!(r.unwrap_err().unwrap(), Error::BadInput.into());
}

#[test]
fn opening_odds_are_respected() {
    let t = setup();
    let now = t.e.ledger().timestamp();
    let id = t.cb.create_market(
        &t.creator, &s(&t.e, "Favourite wins?"), &symbol_short!("Sports"), &s(&t.e, "r"), &s(&t.e, "src"), &s(&t.e, ""), &s(&t.e, ""),
        &(now + 3_600), &Kind::Event, &(1_000 * U), &7_000,
    );
    assert!((t.cb.price_yes(&id) - 7_000).abs() <= 1);
    let p = t.cb.position(&id, &t.creator);
    assert!(p.yes > 0 && p.no == 0);
}

#[test]
fn price_market_settles_from_oracle_and_pays_out() {
    let t = setup();
    let id = price_market(&t, 3_600, 40_000);
    let close = t.cb.get_market(&id).close_time;
    let alice = user(&t, 1_000 * U);
    let bob = user(&t, 1_000 * U);
    let a = t.cb.buy(&alice, &id, &true, &(200 * U), &0);
    t.cb.buy(&bob, &id, &false, &(100 * U), &0);

    // Too early.
    assert_eq!(t.cb.try_settle_price(&id).unwrap_err().unwrap(), Error::MarketNotClosed.into());
    warp(&t, 3_600);
    let slot = close - close % 300;
    t.refl.set(&slot, &(43_900 * DEC14));
    let mut h = Vec::new(&t.e);
    h.push_back(oracle::RsPriceData {
        package_timestamp: (close - 600) * 1000,
        price: U256::from_u128(&t.e, 4_390_100_000_000u128), // 43,901.00 with 8 decimals
        write_timestamp: (close - 590) * 1000,
    });
    t.rs.set(&h);

    assert_eq!(t.cb.settle_price(&id), Outcome::Yes);
    let m = t.cb.get_market(&id);
    assert_eq!(m.status, Status::Resolved);
    assert!(t.cb.try_settle_price(&id).is_err());

    let before = t.token.balance(&alice);
    assert_eq!(t.cb.redeem(&alice, &id), a);
    assert_eq!(t.token.balance(&alice), before + a);
    assert_eq!(t.cb.redeem(&bob, &id), 0);

    // Creator takes back what is left in the pool; contract stays solvent.
    t.cb.claim_pool(&id);
    t.cb.redeem(&t.creator, &id);
    let fees = t.cb.creator_stats(&t.creator).claimable + t.cb.protocol_fees();
    assert_eq!(t.token.balance(&t.cb.address), fees);
    assert_eq!(t.cb.get_market(&id).collateral, 0);
}

#[test]
fn stale_oracle_refuses_then_market_expires_invalid() {
    let t = setup();
    let id = price_market(&t, 3_600, 40_000);
    let carol = user(&t, 1_000 * U);
    let got = t.cb.buy(&carol, &id, &true, &(100 * U), &0);
    warp(&t, 3_600);
    assert_eq!(t.cb.try_settle_price(&id).unwrap_err().unwrap(), Error::StaleOracle.into());
    warp(&t, ORACLE_SETTLE_WINDOW + 1);
    assert_eq!(t.cb.settle_price(&id), Outcome::Invalid);
    // Invalid pays half per share.
    assert_eq!(t.cb.redeem(&carol, &id), got / 2);
}

#[test]
fn disagreeing_oracles_refuse_to_settle() {
    let t = setup();
    let id = price_market(&t, 3_600, 40_000);
    let close = t.cb.get_market(&id).close_time;
    warp(&t, 3_600);
    t.refl.set(&(close - close % 300), &(43_900 * DEC14));
    let mut h = Vec::new(&t.e);
    h.push_back(oracle::RsPriceData {
        package_timestamp: (close - 60) * 1000,
        price: U256::from_u128(&t.e, 3_900_000_000_000u128), // 39,000: 11% lower
        write_timestamp: (close - 50) * 1000,
    });
    t.rs.set(&h);
    assert_eq!(t.cb.try_settle_price(&id).unwrap_err().unwrap(), Error::OracleDisagree.into());
}

#[test]
fn event_market_resolves_optimistically() {
    let t = setup();
    let id = event_market(&t, 3_600);
    let alice = user(&t, 1_000 * U);
    let proposer = user(&t, 100 * U);
    let a = t.cb.buy(&alice, &id, &false, &(100 * U), &0);
    assert!(t.cb.try_settle_price(&id).is_err()); // not a price market
    assert!(t.cb.try_propose(&proposer, &id, &Outcome::No).is_err()); // not closed
    warp(&t, 3_600);
    t.cb.propose(&proposer, &id, &Outcome::No);
    assert_eq!(t.token.balance(&proposer), 50 * U);
    assert_eq!(t.cb.try_finalize(&id).unwrap_err().unwrap(), Error::DisputeWindowOpen.into());
    warp(&t, 2 * 60 * 60);
    assert_eq!(t.cb.finalize(&id), Outcome::No);
    assert_eq!(t.token.balance(&proposer), 100 * U); // bond back
    assert_eq!(t.cb.redeem(&alice, &id), a);
}

#[test]
fn disputed_market_goes_to_council_and_winner_takes_bonds() {
    let t = setup();
    let id = event_market(&t, 3_600);
    let liar = user(&t, 100 * U);
    let honest = user(&t, 100 * U);
    warp(&t, 3_600);
    t.cb.propose(&liar, &id, &Outcome::Yes);
    t.cb.dispute(&honest, &id);
    assert_eq!(t.cb.get_market(&id).status, Status::Disputed);
    assert!(t.cb.try_finalize(&id).is_err());
    t.cb.rule(&id, &Outcome::No);
    assert_eq!(t.token.balance(&honest), 150 * U);
    assert_eq!(t.token.balance(&liar), 50 * U);
    assert_eq!(t.cb.get_market(&id).resolution, Resolution::Final(Outcome::No));
    let _ = &t.admin;
}

#[test]
fn dispute_after_window_is_refused() {
    let t = setup();
    let id = event_market(&t, 3_600);
    let p = user(&t, 100 * U);
    let d = user(&t, 100 * U);
    warp(&t, 3_600);
    t.cb.propose(&p, &id, &Outcome::Yes);
    warp(&t, 2 * 60 * 60);
    assert_eq!(t.cb.try_dispute(&d, &id).unwrap_err().unwrap(), Error::DisputeWindowOver.into());
}

#[test]
fn many_trades_stay_solvent() {
    let t = setup();
    let id = event_market(&t, 3_600);
    let mut traders = std::vec::Vec::new();
    for i in 0..6 {
        let u = user(&t, 1_000 * U);
        let yes = i % 2 == 0;
        t.cb.buy(&u, &id, &yes, &((37 + i as i128 * 53) * U), &0);
        traders.push((u, yes));
    }
    // Half of them sell part of their position.
    for (u, yes) in traders.iter().take(3) {
        let p = t.cb.position(&id, u);
        let held = if *yes { p.yes } else { p.no };
        t.cb.sell(u, &id, yes, &(held / 2), &0);
    }
    warp(&t, 3_600);
    let prop = user(&t, 100 * U);
    t.cb.propose(&prop, &id, &Outcome::Yes);
    warp(&t, 2 * 60 * 60);
    t.cb.finalize(&id);
    for (u, _) in traders.iter() {
        let _ = t.cb.try_redeem(u, &id);
    }
    t.cb.claim_pool(&id);
    t.cb.redeem(&t.creator, &id);
    let fees = t.cb.creator_stats(&t.creator).claimable + t.cb.protocol_fees();
    let bal = t.token.balance(&t.cb.address);
    assert!(bal >= fees, "contract must hold at least the fees it owes");
    assert!(bal - fees < 100, "only rounding dust may remain");
}

#![no_std]
//! Live bets: Yes/No bets at a real price, before and during a match.
//!
//! The price comes from outside Stellar, so a price server signs it. A signed
//! price (`Quote`) is good for one person, one bet, one size and at most
//! `MAX_LIFE` seconds, and can be used once. The other side of every bet is a
//! reserve held by this contract.
//!
//! What the contract guarantees, whatever the server does:
//! - It always holds enough to pay the worst result of every open bet.
//! - A pause (goal, card, review) cancels every price signed before it.
//! - A result can only be corrected or taken back until its hold ends.
//! - If nobody calls a result by `refund_after`, anyone can trigger refunds.
//! - Every bet a person makes stays on record with what it cost and what came
//!   back. Nobody can remove one, so a track record can't hide its losses.
//! - The admin can only withdraw what is not owed to people.
//!
//! What still needs trust: the price server sets fair prices and the operator
//! calls true results.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, BytesN, Env, String, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const BUMP: u32 = 60 * DAY_IN_LEDGERS;
const BUMP_THRESHOLD: u32 = BUMP - 7 * DAY_IN_LEDGERS;
/// Used price numbers only need to outlive the price itself.
const NONCE_LEDGERS: u32 = 100;

const BPS: i128 = 10_000;
/// A signed price can never last longer than this many seconds.
pub const MAX_LIFE: u64 = 60;
const MAX_HOLD: u64 = 24 * 60 * 60;
const MAX_TEXT: u32 = 200;
const MAX_PAGE: u32 = 50;

// Codes start at 101 so they never mean something else in the main contract.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 101,
    BadInput = 102,
    Closed = 103,
    PriceExpired = 104,
    PriceCancelled = 105,
    PriceUsed = 106,
    ReserveFull = 107,
    LossLimit = 108,
    BetTooBig = 109,
    NotEnoughShares = 110,
    NotReady = 111,
    AlreadyExists = 113,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Outcome {
    Yes,
    No,
    /// Called off: everyone gets back what they paid for the shares they hold.
    Void,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Paused,
    /// Result and the moment it was called.
    Called(Outcome, u64),
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Config {
    pub admin: Address,
    /// Opens, pauses and calls bets.
    pub operator: Address,
    pub token: Address,
    /// Public key of the price server.
    pub price_key: BytesN<32>,
    pub fee_bps: i128,
    pub max_bet: i128,
    /// Most the reserve can lose on the open shares of one bet.
    pub max_loss: i128,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct LiveBet {
    pub id: u64,
    pub question: String,
    /// Which real event decides it and where its price comes from.
    pub key: String,
    pub status: Status,
    /// Goes up at every pause, resume and result. A price names its round.
    pub round: u32,
    /// Seconds between calling the result and paying it.
    pub hold: u64,
    pub refund_after: u64,
    pub yes: i128,
    pub no: i128,
    pub cost: i128,
    /// How many entries `holders` has for this bet.
    pub holders: u32,
}

/// One person on one bet. Kept after selling out and after the payout.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Holding {
    pub yes: i128,
    pub no: i128,
    /// Each side keeps its own cost, so a refund is always exact.
    pub cost_yes: i128,
    pub cost_no: i128,
    /// All the tUSD this person ever put into this bet.
    pub spent: i128,
    /// All the tUSD that came back: sales, the payout and refunds.
    pub received: i128,
    /// The payout is done. `yes` and `no` still show what was held at the end.
    pub paid: bool,
}

/// What the price server signs.
#[contracttype]
#[derive(Clone, Debug)]
pub struct Quote {
    pub contract: Address,
    pub who: Address,
    pub id: u64,
    pub buy: bool,
    pub yes: bool,
    /// Buying: tUSD to spend, fee included. Selling: shares to sell.
    pub qty: i128,
    /// Price of one share in hundredths of a cent: 6,400 is 64¢.
    pub price: i128,
    pub round: u32,
    pub until: u64,
    pub nonce: u64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    Owed,
    Count,
    Bet(u64),
    /// Bets by the event that decides them, so the same one cannot open twice.
    ByKey(String),
    Holding(u64, Address),
    /// Who to pay, in the order they first bought.
    Holder(u64, u32),
    Used(u64),
}

#[contractevent(topics = ["opened"], data_format = "map")]
pub struct Opened {
    #[topic]
    pub id: u64,
    pub key: String,
}

#[contractevent(topics = ["live_trade"], data_format = "map")]
pub struct LiveTrade {
    #[topic]
    pub id: u64,
    #[topic]
    pub who: Address,
    pub buy: bool,
    pub yes: bool,
    /// tUSD paid in, or paid out after the fee.
    pub amount: i128,
    pub shares: i128,
    pub price: i128,
}

#[contractevent(topics = ["status"], data_format = "map")]
pub struct StatusChanged {
    #[topic]
    pub id: u64,
    pub status: Status,
}

#[contractevent(topics = ["paid"], data_format = "map")]
pub struct Paid {
    #[topic]
    pub id: u64,
    #[topic]
    pub who: Address,
    pub amount: i128,
}

// ---------- storage helpers ----------

fn config(e: &Env) -> Config {
    e.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP);
    e.storage().instance().get(&Key::Config).unwrap()
}

fn load(e: &Env, id: u64) -> LiveBet {
    let key = Key::Bet(id);
    match e.storage().persistent().get::<_, LiveBet>(&key) {
        Some(b) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            b
        }
        None => panic_with_error!(e, Error::NotFound),
    }
}

/// The most this bet can still cost: the bigger side, or all money back.
fn worst(b: &LiveBet) -> i128 {
    b.yes.max(b.no).max(b.cost)
}

fn owed(e: &Env) -> i128 {
    e.storage().instance().get(&Key::Owed).unwrap_or(0)
}

/// Saves a bet and keeps the running total of what is owed in step with it.
fn save(e: &Env, b: &LiveBet, worst_before: i128) {
    e.storage().instance().set(&Key::Owed, &(owed(e) - worst_before + worst(b)));
    let key = Key::Bet(b.id);
    e.storage().persistent().set(&key, b);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

fn load_holding(e: &Env, id: u64, who: &Address) -> Holding {
    let key = Key::Holding(id, who.clone());
    match e.storage().persistent().get::<_, Holding>(&key) {
        Some(h) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            h
        }
        None => Holding::default(),
    }
}

fn save_holding(e: &Env, id: u64, who: &Address, h: &Holding) {
    let key = Key::Holding(id, who.clone());
    e.storage().persistent().set(&key, h);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

/// Pays one person once and marks it. The caller saves `b`.
fn pay_out(e: &Env, cfg: &Config, b: &mut LiveBet, outcome: Outcome, who: &Address) -> i128 {
    let mut h = load_holding(e, b.id, who);
    if h.paid || (h.yes == 0 && h.no == 0) {
        return 0;
    }
    let amount = match outcome {
        Outcome::Yes => h.yes,
        Outcome::No => h.no,
        Outcome::Void => h.cost_yes + h.cost_no,
    };
    b.yes -= h.yes;
    b.no -= h.no;
    b.cost -= h.cost_yes + h.cost_no;
    h.received += amount;
    h.paid = true;
    save_holding(e, b.id, who, &h);
    if amount > 0 {
        TokenClient::new(e, &cfg.token).transfer(&e.current_contract_address(), who, &amount);
    }
    Paid { id: b.id, who: who.clone(), amount }.publish(e);
    amount
}

/// True once the hold is over: from then on the result can never change.
fn is_final(b: &LiveBet, now: u64) -> bool {
    matches!(b.status, Status::Called(_, at) if now >= at + b.hold)
}

/// The final result, or an error while it can still change.
fn final_result(e: &Env, b: &LiveBet) -> Outcome {
    match b.status {
        Status::Called(outcome, _) if is_final(b, e.ledger().timestamp()) => outcome,
        _ => panic_with_error!(e, Error::NotReady),
    }
}

fn set_status(e: &Env, mut b: LiveBet, status: Status) {
    let before = worst(&b);
    b.status = status;
    b.round += 1;
    save(e, &b, before);
    StatusChanged { id: b.id, status }.publish(e);
}

/// Moves every listed bet that `may` change to `to`, and counts them.
fn switch(e: &Env, ids: Vec<u64>, to: Status, may: impl Fn(&LiveBet) -> bool) -> u32 {
    config(e).operator.require_auth();
    let mut changed = 0;
    for id in ids.iter() {
        let b = load(e, id);
        if may(&b) {
            set_status(e, b, to);
            changed += 1;
        }
    }
    changed
}

fn require_covered(e: &Env, cfg: &Config) {
    let held = TokenClient::new(e, &cfg.token).balance(&e.current_contract_address());
    if owed(e) > held {
        panic_with_error!(e, Error::ReserveFull);
    }
}

/// Checks a signed price and uses it up. One price places one bet, so a
/// double tap or a retry can never place it twice.
fn accept(e: &Env, cfg: &Config, q: &Quote, sig: &BytesN<64>, buy: bool) -> LiveBet {
    q.who.require_auth();
    e.crypto().ed25519_verify(&cfg.price_key, &q.clone().to_xdr(e), sig);
    if q.contract != e.current_contract_address()
        || q.buy != buy
        || q.qty <= 0
        || !(100..=9_900).contains(&q.price)
    {
        panic_with_error!(e, Error::BadInput);
    }
    let now = e.ledger().timestamp();
    if now > q.until || q.until > now + MAX_LIFE {
        panic_with_error!(e, Error::PriceExpired);
    }
    let b = load(e, q.id);
    if b.status != Status::Open || now >= b.refund_after {
        panic_with_error!(e, Error::Closed);
    }
    if b.round != q.round {
        panic_with_error!(e, Error::PriceCancelled);
    }
    let used = Key::Used(q.nonce);
    if e.storage().temporary().has(&used) {
        panic_with_error!(e, Error::PriceUsed);
    }
    e.storage().temporary().set(&used, &true);
    e.storage().temporary().extend_ttl(&used, NONCE_LEDGERS, NONCE_LEDGERS);
    b
}

#[contract]
pub struct Live;

#[contractimpl]
impl Live {
    pub fn __constructor(
        e: Env,
        admin: Address,
        operator: Address,
        token: Address,
        price_key: BytesN<32>,
        fee_bps: i128,
        max_bet: i128,
        max_loss: i128,
    ) {
        if !(0..=1_000).contains(&fee_bps) || max_bet <= 0 || max_loss <= 0 {
            panic_with_error!(&e, Error::BadInput);
        }
        let cfg = Config { admin, operator, token, price_key, fee_bps, max_bet, max_loss };
        e.storage().instance().set(&Key::Config, &cfg);
    }

    // ---------- people ----------

    /// Buy shares at a signed price. Returns the shares bought.
    pub fn buy(e: Env, quote: Quote, sig: BytesN<64>) -> i128 {
        let cfg = config(&e);
        let mut b = accept(&e, &cfg, &quote, &sig, true);
        if quote.qty > cfg.max_bet {
            panic_with_error!(&e, Error::BetTooBig);
        }
        let shares = (quote.qty - quote.qty * cfg.fee_bps / BPS) * BPS / quote.price;
        if shares <= 0 {
            panic_with_error!(&e, Error::BadInput);
        }
        let before = worst(&b);
        let mut h = load_holding(&e, b.id, &quote.who);
        if h.spent == 0 {
            let key = Key::Holder(b.id, b.holders);
            e.storage().persistent().set(&key, &quote.who);
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            b.holders += 1;
        }
        if quote.yes {
            h.yes += shares;
            h.cost_yes += quote.qty;
            b.yes += shares;
        } else {
            h.no += shares;
            h.cost_no += quote.qty;
            b.no += shares;
        }
        h.spent += quote.qty;
        b.cost += quote.qty;
        if worst(&b) - b.cost > cfg.max_loss {
            panic_with_error!(&e, Error::LossLimit);
        }
        save(&e, &b, before);
        save_holding(&e, b.id, &quote.who, &h);
        TokenClient::new(&e, &cfg.token).transfer(
            &quote.who,
            &e.current_contract_address(),
            &quote.qty,
        );
        require_covered(&e, &cfg);
        LiveTrade {
            id: b.id,
            who: quote.who,
            buy: true,
            yes: quote.yes,
            amount: quote.qty,
            shares,
            price: quote.price,
        }
        .publish(&e);
        shares
    }

    /// Sell shares at a signed price. Returns the tUSD paid out.
    pub fn sell(e: Env, quote: Quote, sig: BytesN<64>) -> i128 {
        let cfg = config(&e);
        let mut b = accept(&e, &cfg, &quote, &sig, false);
        let before = worst(&b);
        let mut h = load_holding(&e, b.id, &quote.who);
        let (held, cost) = if quote.yes { (h.yes, h.cost_yes) } else { (h.no, h.cost_no) };
        if held < quote.qty {
            panic_with_error!(&e, Error::NotEnoughShares);
        }
        let cost_sold = cost * quote.qty / held;
        if quote.yes {
            h.yes -= quote.qty;
            h.cost_yes -= cost_sold;
            b.yes -= quote.qty;
        } else {
            h.no -= quote.qty;
            h.cost_no -= cost_sold;
            b.no -= quote.qty;
        }
        b.cost -= cost_sold;
        let gross = quote.qty * quote.price / BPS;
        let out = gross - gross * cfg.fee_bps / BPS;
        h.received += out;
        save(&e, &b, before);
        save_holding(&e, b.id, &quote.who, &h);
        if out > 0 {
            TokenClient::new(&e, &cfg.token).transfer(
                &e.current_contract_address(),
                &quote.who,
                &out,
            );
        }
        require_covered(&e, &cfg);
        LiveTrade {
            id: b.id,
            who: quote.who,
            buy: false,
            yes: quote.yes,
            amount: out,
            shares: quote.qty,
            price: quote.price,
        }
        .publish(&e);
        out
    }

    /// Pay people on bets whose result is final, in one go. Anyone can call
    /// this; the money only ever goes to the person who holds the bet. Someone
    /// already paid is skipped. Returns the total paid.
    pub fn pay(e: Env, list: Vec<(u64, Address)>) -> i128 {
        let cfg = config(&e);
        let mut total = 0;
        for (id, who) in list.iter() {
            let mut b = load(&e, id);
            let outcome = final_result(&e, &b);
            let before = worst(&b);
            total += pay_out(&e, &cfg, &mut b, outcome, &who);
            save(&e, &b, before);
        }
        total
    }

    /// Nobody called the result in time: anyone can turn the bet into refunds.
    pub fn refund_late(e: Env, id: u64) {
        config(&e);
        let b = load(&e, id);
        if let Status::Called(..) = b.status {
            panic_with_error!(&e, Error::Closed);
        }
        let now = e.ledger().timestamp();
        if now < b.refund_after {
            panic_with_error!(&e, Error::NotReady);
        }
        set_status(&e, b, Status::Called(Outcome::Void, now));
    }

    // ---------- operator ----------

    /// Open a bet and return its id. One event (`key`) can only open once.
    pub fn open(e: Env, question: String, key: String, hold: u64, refund_after: u64) -> u64 {
        config(&e).operator.require_auth();
        let text_ok = |s: &String| s.len() > 0 && s.len() <= MAX_TEXT;
        if !text_ok(&question)
            || !text_ok(&key)
            || hold > MAX_HOLD
            || refund_after <= e.ledger().timestamp()
        {
            panic_with_error!(&e, Error::BadInput);
        }
        let by_key = Key::ByKey(key.clone());
        if e.storage().persistent().has(&by_key) {
            panic_with_error!(&e, Error::AlreadyExists);
        }
        let id = Self::count(e.clone()) + 1;
        e.storage().instance().set(&Key::Count, &id);
        e.storage().persistent().set(&by_key, &id);
        e.storage().persistent().extend_ttl(&by_key, BUMP_THRESHOLD, BUMP);
        let b = LiveBet {
            id,
            question,
            key: key.clone(),
            status: Status::Open,
            round: 0,
            hold,
            refund_after,
            yes: 0,
            no: 0,
            cost: 0,
            holders: 0,
        };
        save(&e, &b, 0);
        Opened { id, key }.publish(&e);
        id
    }

    /// A goal, card or review: every price signed before this stops working.
    /// Also takes back a result that turns out doubtful, until its hold ends.
    /// Takes every bet on the match at once and returns how many changed.
    pub fn pause(e: Env, ids: Vec<u64>) -> u32 {
        let now = e.ledger().timestamp();
        switch(&e, ids, Status::Paused, |b| b.status != Status::Paused && !is_final(b, now))
    }

    pub fn resume(e: Env, ids: Vec<u64>) -> u32 {
        switch(&e, ids, Status::Open, |b| b.status == Status::Paused)
    }

    /// Call results as soon as they are known, even mid-match. A result can be
    /// corrected until its hold ends, and each correction restarts the hold.
    /// Skips one that is final or already has this result, so calling twice by
    /// accident delays nobody. Returns how many were called.
    pub fn call(e: Env, results: Vec<(u64, Outcome)>) -> u32 {
        config(&e).operator.require_auth();
        let now = e.ledger().timestamp();
        let mut called = 0;
        for (id, outcome) in results.iter() {
            let b = load(&e, id);
            let same = matches!(b.status, Status::Called(was, _) if was == outcome);
            if !same && !is_final(&b, now) {
                set_status(&e, b, Status::Called(outcome, now));
                called += 1;
            }
        }
        called
    }

    // ---------- admin ----------

    /// Swap the operator or the price key. Prices from an old key stop at once.
    pub fn set_keys(e: Env, operator: Address, price_key: BytesN<32>) {
        let mut cfg = config(&e);
        cfg.admin.require_auth();
        cfg.operator = operator;
        cfg.price_key = price_key;
        e.storage().instance().set(&Key::Config, &cfg);
    }

    /// Take out reserve that is not owed to anyone.
    pub fn withdraw(e: Env, amount: i128) {
        let cfg = config(&e);
        cfg.admin.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, Error::BadInput);
        }
        TokenClient::new(&e, &cfg.token).transfer(
            &e.current_contract_address(),
            &cfg.admin,
            &amount,
        );
        require_covered(&e, &cfg);
    }

    // ---------- views ----------

    pub fn settings(e: Env) -> Config {
        config(&e)
    }

    pub fn count(e: Env) -> u64 {
        e.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn bet(e: Env, id: u64) -> LiveBet {
        load(&e, id)
    }

    /// Bets from id `start` (the first is 1), at most 50 at a time.
    pub fn bets(e: Env, start: u64, limit: u32) -> Vec<LiveBet> {
        let start = start.max(1);
        let end = start.saturating_add(limit.min(MAX_PAGE) as u64);
        let mut out = Vec::new(&e);
        for id in start..end.min(Self::count(e.clone()) + 1) {
            out.push_back(load(&e, id));
        }
        out
    }

    /// The bet on an event, or 0 if it was never opened.
    pub fn find(e: Env, key: String) -> u64 {
        e.storage().persistent().get(&Key::ByKey(key)).unwrap_or(0)
    }

    pub fn holding(e: Env, id: u64, who: Address) -> Holding {
        load_holding(&e, id, &who)
    }

    /// Everyone who has bought this bet, at most 50 at a time.
    pub fn holders(e: Env, id: u64, start: u32, limit: u32) -> Vec<Address> {
        let end = start.saturating_add(limit.min(MAX_PAGE)).min(load(&e, id).holders);
        let mut out = Vec::new(&e);
        for i in start..end {
            out.push_back(e.storage().persistent().get(&Key::Holder(id, i)).unwrap());
        }
        out
    }

    /// The most the reserve could have to pay across every open bet.
    pub fn owed(e: Env) -> i128 {
        owed(&e)
    }
}

#[cfg(test)]
mod test;

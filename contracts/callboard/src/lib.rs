#![no_std]
//! Callboard: a prediction market where market creators earn from trading.
//!
//! One contract holds every market. Each market is a binary YES/NO question
//! with a fixed-product pool (see `math`). Every trade pays a fee: part goes
//! to the market's creator, the rest to the protocol treasury.
//!
//! Two ways a market resolves:
//! - Price markets settle themselves from Reflector, cross-checked against
//!   RedStone, and refuse to settle on stale or disagreeing prices.
//! - Event markets resolve optimistically: anyone proposes the outcome with a
//!   bond, anyone can dispute within a window, and a dispute is ruled by the
//!   admin (the "council"). The admin cannot touch user funds otherwise.

mod math;
mod oracle;

use oracle::{Asset, ReflectorClient};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, String, Symbol, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const BUMP: u32 = 60 * DAY_IN_LEDGERS;
const BUMP_THRESHOLD: u32 = BUMP - 7 * DAY_IN_LEDGERS;

/// After this long past expiry, a price market with no oracle reading
/// resolves Invalid (Reflector keeps about 12-24h of history).
pub const ORACLE_SETTLE_WINDOW: u64 = 12 * 60 * 60;

const MAX_QUESTION: u32 = 200;
const MAX_RULES: u32 = 1_200;
const MAX_SOURCE: u32 = 300;
const MAX_GROUP: u32 = 160;
const MAX_IMAGE: u32 = 300;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    BadInput = 2,
    SeedTooSmall = 3,
    MarketClosed = 4,
    MarketNotClosed = 5,
    WrongStatus = 6,
    WrongKind = 7,
    Slippage = 8,
    NotEnoughShares = 9,
    StaleOracle = 10,
    OracleDisagree = 11,
    DisputeWindowOpen = 12,
    DisputeWindowOver = 13,
    NotCreator = 14,
    NothingToClaim = 15,
    UnknownFeed = 16,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub token: Address,
    pub reflector: Address,
    pub redstone: Address,
    /// Total trade fee in basis points (200 = 2%).
    pub fee_bps: i128,
    /// Share of the fee paid to the market creator, in basis points of the fee.
    pub creator_share_bps: i128,
    /// Minimum seed liquidity to open a market.
    pub min_seed: i128,
    /// Bond to propose or dispute an event outcome.
    pub bond: i128,
    /// Seconds a proposal can be disputed.
    pub dispute_window: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceSpec {
    /// Reflector/RedStone feed symbol, e.g. BTC.
    pub asset: Symbol,
    /// Strike in Reflector units (14 decimals, USD).
    pub strike: i128,
    /// true: YES if price > strike; false: YES if price < strike.
    pub above: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Kind {
    Event,
    Price(PriceSpec),
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Proposed,
    Disputed,
    Resolved,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Outcome {
    Yes,
    No,
    Invalid,
}

/// Final outcome of a market (`Pending` until resolved).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Resolution {
    Pending,
    Final(Outcome),
}

/// Current outcome proposal of an event market, if any.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ProposalSlot {
    Empty,
    Active(Proposal),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Proposal {
    pub proposer: Address,
    pub outcome: Outcome,
    pub at: u64,
    pub disputer: Option<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Market {
    pub id: u64,
    pub creator: Address,
    pub question: String,
    pub category: Symbol,
    pub rules: String,
    pub source: String,
    /// Markets with the same non-empty group belong to one event, e.g. the
    /// home / draw / away markets of a football match.
    pub group: String,
    /// Optional image URL (team crest, logo) shown by the app.
    pub image: String,
    pub created_at: u64,
    pub close_time: u64,
    pub kind: Kind,
    pub status: Status,
    pub resolution: Resolution,
    pub proposal: ProposalSlot,
    pub pool_yes: i128,
    pub pool_no: i128,
    /// Complete sets outstanding (collateral held for this market).
    pub collateral: i128,
    pub volume: i128,
    pub trades: u32,
    pub creator_fees: i128,
    /// Bond held for this market (proposal + dispute).
    pub bond_held: i128,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Position {
    pub yes: i128,
    pub no: i128,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct CreatorStats {
    pub markets: u32,
    pub earned: i128,
    pub claimable: i128,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    NextId,
    ProtocolFees,
    Market(u64),
    Pos(u64, Address),
    Creator(Address),
}

#[contractevent(topics = ["created"], data_format = "map")]
pub struct MarketCreated {
    #[topic]
    pub id: u64,
    #[topic]
    pub creator: Address,
    pub category: Symbol,
    pub close_time: u64,
    pub seed: i128,
    pub price_yes_bps: i128,
}

#[contractevent(topics = ["trade"], data_format = "map")]
pub struct Trade {
    #[topic]
    pub id: u64,
    #[topic]
    pub trader: Address,
    pub buy: bool,
    pub yes: bool,
    pub amount: i128,
    pub shares: i128,
    pub fee: i128,
    pub price_yes_bps: i128,
}

#[contractevent(topics = ["proposed"], data_format = "map")]
pub struct Proposed {
    #[topic]
    pub id: u64,
    pub proposer: Address,
    pub outcome: Outcome,
}

#[contractevent(topics = ["disputed"], data_format = "map")]
pub struct Disputed {
    #[topic]
    pub id: u64,
    pub disputer: Address,
}

#[contractevent(topics = ["resolved"], data_format = "map")]
pub struct Resolved {
    #[topic]
    pub id: u64,
    pub outcome: Outcome,
    /// "oracle", "optimistic", "council" or "expired"
    pub via: Symbol,
    pub price: i128,
    pub check_price: i128,
}

#[contractevent(topics = ["redeemed"], data_format = "map")]
pub struct Redeemed {
    #[topic]
    pub id: u64,
    #[topic]
    pub user: Address,
    pub payout: i128,
}

#[contractevent(topics = ["claimed"], data_format = "map")]
pub struct CreatorClaimed {
    #[topic]
    pub creator: Address,
    pub amount: i128,
}

#[contract]
pub struct Callboard;

// ---------- storage helpers ----------

fn config(e: &Env) -> Config {
    e.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP);
    e.storage().instance().get(&Key::Config).unwrap()
}

fn load_market(e: &Env, id: u64) -> Market {
    let key = Key::Market(id);
    match e.storage().persistent().get::<_, Market>(&key) {
        Some(m) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            m
        }
        None => panic_with_error!(e, Error::NotFound),
    }
}

fn save_market(e: &Env, m: &Market) {
    let key = Key::Market(m.id);
    e.storage().persistent().set(&key, m);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

fn load_pos(e: &Env, id: u64, who: &Address) -> Position {
    let key = Key::Pos(id, who.clone());
    match e.storage().persistent().get::<_, Position>(&key) {
        Some(p) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            p
        }
        None => Position::default(),
    }
}

fn save_pos(e: &Env, id: u64, who: &Address, p: &Position) {
    let key = Key::Pos(id, who.clone());
    if p.yes == 0 && p.no == 0 {
        e.storage().persistent().remove(&key);
    } else {
        e.storage().persistent().set(&key, p);
        e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
    }
}

fn load_creator(e: &Env, who: &Address) -> CreatorStats {
    e.storage().persistent().get(&Key::Creator(who.clone())).unwrap_or_default()
}

fn save_creator(e: &Env, who: &Address, s: &CreatorStats) {
    let key = Key::Creator(who.clone());
    e.storage().persistent().set(&key, s);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

fn add_protocol_fees(e: &Env, amount: i128) {
    let cur: i128 = e.storage().instance().get(&Key::ProtocolFees).unwrap_or(0);
    e.storage().instance().set(&Key::ProtocolFees, &(cur + amount));
}

/// Split a fee between creator and protocol; credits both. Returns creator part.
fn take_fee(e: &Env, cfg: &Config, m: &mut Market, fee: i128) -> i128 {
    let creator_part = fee * cfg.creator_share_bps / math::BPS;
    let protocol_part = fee - creator_part;
    let mut cs = load_creator(e, &m.creator);
    cs.earned += creator_part;
    cs.claimable += creator_part;
    save_creator(e, &m.creator, &cs);
    m.creator_fees += creator_part;
    add_protocol_fees(e, protocol_part);
    creator_part
}

fn active_proposal(e: &Env, m: &Market) -> Proposal {
    match &m.proposal {
        ProposalSlot::Active(p) => p.clone(),
        ProposalSlot::Empty => panic_with_error!(e, Error::WrongStatus),
    }
}

fn check_len(e: &Env, s: &String, max: u32) {
    if s.len() > max {
        panic_with_error!(e, Error::BadInput);
    }
}

fn resolve(e: &Env, m: &mut Market, outcome: Outcome, via: &str, price: i128, check_price: i128) {
    m.status = Status::Resolved;
    m.resolution = Resolution::Final(outcome);
    Resolved { id: m.id, outcome, via: Symbol::new(e, via), price, check_price }.publish(e);
}

#[contractimpl]
impl Callboard {
    pub fn __constructor(e: Env, admin: Address, token: Address, reflector: Address, redstone: Address) {
        let cfg = Config {
            admin,
            token,
            reflector,
            redstone,
            fee_bps: 200,
            creator_share_bps: 5_000,
            min_seed: 100 * 10_000_000,
            bond: 50 * 10_000_000,
            dispute_window: 2 * 60 * 60,
        };
        e.storage().instance().set(&Key::Config, &cfg);
        e.storage().instance().set(&Key::NextId, &1u64);
    }

    // ---------- markets ----------

    /// Open a market. `seed` tUSD is moved from the creator into the pool;
    /// `yes_bps` sets the opening YES probability (500..=9500).
    #[allow(clippy::too_many_arguments)]
    pub fn create_market(
        e: Env,
        creator: Address,
        question: String,
        category: Symbol,
        rules: String,
        source: String,
        group: String,
        image: String,
        close_time: u64,
        kind: Kind,
        seed: i128,
        yes_bps: i128,
    ) -> u64 {
        creator.require_auth();
        let cfg = config(&e);
        let now = e.ledger().timestamp();
        check_len(&e, &question, MAX_QUESTION);
        check_len(&e, &rules, MAX_RULES);
        check_len(&e, &source, MAX_SOURCE);
        check_len(&e, &group, MAX_GROUP);
        check_len(&e, &image, MAX_IMAGE);
        if question.len() == 0 || close_time <= now + 60 || !(500..=9_500).contains(&yes_bps) {
            panic_with_error!(&e, Error::BadInput);
        }
        if let Kind::Price(spec) = &kind {
            if oracle::feed_name(&e, &spec.asset).is_none() {
                panic_with_error!(&e, Error::UnknownFeed);
            }
            if spec.strike <= 0 {
                panic_with_error!(&e, Error::BadInput);
            }
        }
        if seed < cfg.min_seed {
            panic_with_error!(&e, Error::SeedTooSmall);
        }

        TokenClient::new(&e, &cfg.token).transfer(&creator, &e.current_contract_address(), &seed);

        let id: u64 = e.storage().instance().get(&Key::NextId).unwrap();
        e.storage().instance().set(&Key::NextId, &(id + 1));

        let (py, pn, cy, cn) = math::seed(seed, yes_bps);
        if cy > 0 || cn > 0 {
            save_pos(&e, id, &creator, &Position { yes: cy, no: cn });
        }
        let m = Market {
            id,
            creator: creator.clone(),
            question,
            category: category.clone(),
            rules,
            source,
            group,
            image,
            created_at: now,
            close_time,
            kind,
            status: Status::Open,
            resolution: Resolution::Pending,
            proposal: ProposalSlot::Empty,
            pool_yes: py,
            pool_no: pn,
            collateral: seed,
            volume: 0,
            trades: 0,
            creator_fees: 0,
            bond_held: 0,
        };
        save_market(&e, &m);
        let mut cs = load_creator(&e, &creator);
        cs.markets += 1;
        save_creator(&e, &creator, &cs);
        MarketCreated {
            id,
            creator,
            category,
            close_time,
            seed,
            price_yes_bps: math::price_yes_bps(py, pn),
        }
        .publish(&e);
        id
    }

    // ---------- trading ----------

    /// Spend `amount` tUSD on YES (`yes = true`) or NO shares.
    pub fn buy(e: Env, trader: Address, id: u64, yes: bool, amount: i128, min_shares: i128) -> i128 {
        trader.require_auth();
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.status != Status::Open || e.ledger().timestamp() >= m.close_time {
            panic_with_error!(&e, Error::MarketClosed);
        }
        if amount <= 0 {
            panic_with_error!(&e, Error::BadInput);
        }
        TokenClient::new(&e, &cfg.token).transfer(&trader, &e.current_contract_address(), &amount);

        let fee = amount * cfg.fee_bps / math::BPS;
        let x = amount - fee;
        let shares = if yes {
            let (out, y2, n2) = math::buy(m.pool_yes, m.pool_no, x);
            m.pool_yes = y2;
            m.pool_no = n2;
            out
        } else {
            let (out, n2, y2) = math::buy(m.pool_no, m.pool_yes, x);
            m.pool_yes = y2;
            m.pool_no = n2;
            out
        };
        if shares < min_shares || shares <= 0 {
            panic_with_error!(&e, Error::Slippage);
        }
        m.collateral += x;
        take_fee(&e, &cfg, &mut m, fee);
        m.volume += amount;
        m.trades += 1;

        let mut p = load_pos(&e, id, &trader);
        if yes { p.yes += shares } else { p.no += shares }
        save_pos(&e, id, &trader, &p);
        let price = math::price_yes_bps(m.pool_yes, m.pool_no);
        save_market(&e, &m);
        Trade { id, trader, buy: true, yes, amount, shares, fee, price_yes_bps: price }.publish(&e);
        shares
    }

    /// Sell `shares` YES or NO shares back to the pool. Returns tUSD received.
    pub fn sell(e: Env, trader: Address, id: u64, yes: bool, shares: i128, min_out: i128) -> i128 {
        trader.require_auth();
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.status != Status::Open || e.ledger().timestamp() >= m.close_time {
            panic_with_error!(&e, Error::MarketClosed);
        }
        if shares <= 0 {
            panic_with_error!(&e, Error::BadInput);
        }
        let mut p = load_pos(&e, id, &trader);
        let held = if yes { p.yes } else { p.no };
        if held < shares {
            panic_with_error!(&e, Error::NotEnoughShares);
        }
        let gross = if yes {
            let (r, y2, n2) = math::sell(m.pool_yes, m.pool_no, shares);
            m.pool_yes = y2;
            m.pool_no = n2;
            r
        } else {
            let (r, n2, y2) = math::sell(m.pool_no, m.pool_yes, shares);
            m.pool_yes = y2;
            m.pool_no = n2;
            r
        };
        let fee = gross * cfg.fee_bps / math::BPS;
        let out = gross - fee;
        if out < min_out || out <= 0 {
            panic_with_error!(&e, Error::Slippage);
        }
        m.collateral -= gross;
        take_fee(&e, &cfg, &mut m, fee);
        m.volume += gross;
        m.trades += 1;
        if yes { p.yes -= shares } else { p.no -= shares }
        save_pos(&e, id, &trader, &p);
        let price = math::price_yes_bps(m.pool_yes, m.pool_no);
        save_market(&e, &m);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &trader, &out);
        Trade { id, trader, buy: false, yes, amount: out, shares, fee, price_yes_bps: price }.publish(&e);
        out
    }

    /// Shares a buy of `amount` would get, and the YES price after it.
    pub fn quote_buy(e: Env, id: u64, yes: bool, amount: i128) -> (i128, i128) {
        let cfg = config(&e);
        let m = load_market(&e, id);
        if amount <= 0 {
            return (0, math::price_yes_bps(m.pool_yes, m.pool_no));
        }
        let x = amount - amount * cfg.fee_bps / math::BPS;
        let (out, y2, n2) = if yes {
            math::buy(m.pool_yes, m.pool_no, x)
        } else {
            let (o, n2, y2) = math::buy(m.pool_no, m.pool_yes, x);
            (o, y2, n2)
        };
        (out, math::price_yes_bps(y2, n2))
    }

    /// tUSD a sale of `shares` would return (after fee), and the YES price after it.
    pub fn quote_sell(e: Env, id: u64, yes: bool, shares: i128) -> (i128, i128) {
        let cfg = config(&e);
        let m = load_market(&e, id);
        if shares <= 0 {
            return (0, math::price_yes_bps(m.pool_yes, m.pool_no));
        }
        let (r, y2, n2) = if yes {
            math::sell(m.pool_yes, m.pool_no, shares)
        } else {
            let (r, n2, y2) = math::sell(m.pool_no, m.pool_yes, shares);
            (r, y2, n2)
        };
        (r - r * cfg.fee_bps / math::BPS, math::price_yes_bps(y2, n2))
    }

    // ---------- resolution: price markets ----------

    /// Settle a price market from the oracles. Anyone can call it after close.
    pub fn settle_price(e: Env, id: u64) -> Outcome {
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        let spec = match &m.kind {
            Kind::Price(s) => s.clone(),
            Kind::Event => panic_with_error!(&e, Error::WrongKind),
        };
        if m.status != Status::Open {
            panic_with_error!(&e, Error::WrongStatus);
        }
        let now = e.ledger().timestamp();
        let t = m.close_time;
        if now < t {
            panic_with_error!(&e, Error::MarketNotClosed);
        }
        let reflector = ReflectorClient::new(&e, &cfg.reflector);
        let res = reflector.resolution() as u64;
        let slot = if res > 0 { t - t % res } else { t };
        let reading = reflector.price(&Asset::Other(spec.asset.clone()), &slot);
        let price = match reading {
            Some(p) if t.saturating_sub(p.timestamp) <= oracle::REFLECTOR_MAX_GAP && p.price > 0 => p.price,
            _ => {
                if now > t + ORACLE_SETTLE_WINDOW {
                    resolve(&e, &mut m, Outcome::Invalid, "expired", 0, 0);
                    save_market(&e, &m);
                    return Outcome::Invalid;
                }
                panic_with_error!(&e, Error::StaleOracle)
            }
        };
        let mut check = 0i128;
        if let Some((rs_price, rs_ts)) = oracle::redstone_at(&e, &cfg.redstone, &spec.asset, t) {
            if t - rs_ts <= oracle::REDSTONE_MAX_AGE {
                let diff = (price - rs_price).abs();
                if diff * math::BPS > price * oracle::MAX_DIVERGENCE_BPS {
                    panic_with_error!(&e, Error::OracleDisagree);
                }
                check = rs_price;
            }
        }
        let yes_wins = if spec.above { price > spec.strike } else { price < spec.strike };
        let outcome = if yes_wins { Outcome::Yes } else { Outcome::No };
        resolve(&e, &mut m, outcome, "oracle", price, check);
        save_market(&e, &m);
        outcome
    }

    // ---------- resolution: event markets ----------

    /// Propose the outcome of a closed event market, posting the bond.
    pub fn propose(e: Env, proposer: Address, id: u64, outcome: Outcome) {
        proposer.require_auth();
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.kind != Kind::Event {
            panic_with_error!(&e, Error::WrongKind);
        }
        if m.status != Status::Open {
            panic_with_error!(&e, Error::WrongStatus);
        }
        if e.ledger().timestamp() < m.close_time {
            panic_with_error!(&e, Error::MarketNotClosed);
        }
        TokenClient::new(&e, &cfg.token).transfer(&proposer, &e.current_contract_address(), &cfg.bond);
        m.bond_held += cfg.bond;
        m.status = Status::Proposed;
        m.proposal = ProposalSlot::Active(Proposal { proposer: proposer.clone(), outcome, at: e.ledger().timestamp(), disputer: None });
        save_market(&e, &m);
        Proposed { id, proposer, outcome }.publish(&e);
    }

    /// Dispute a proposal within the window, posting an equal bond.
    pub fn dispute(e: Env, disputer: Address, id: u64) {
        disputer.require_auth();
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.status != Status::Proposed {
            panic_with_error!(&e, Error::WrongStatus);
        }
        let mut prop = active_proposal(&e, &m);
        if e.ledger().timestamp() >= prop.at + cfg.dispute_window {
            panic_with_error!(&e, Error::DisputeWindowOver);
        }
        TokenClient::new(&e, &cfg.token).transfer(&disputer, &e.current_contract_address(), &cfg.bond);
        m.bond_held += cfg.bond;
        prop.disputer = Some(disputer.clone());
        m.proposal = ProposalSlot::Active(prop);
        m.status = Status::Disputed;
        save_market(&e, &m);
        Disputed { id, disputer }.publish(&e);
    }

    /// Accept an undisputed proposal once the window has passed. Anyone can call.
    pub fn finalize(e: Env, id: u64) -> Outcome {
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.status != Status::Proposed {
            panic_with_error!(&e, Error::WrongStatus);
        }
        let prop = active_proposal(&e, &m);
        if e.ledger().timestamp() < prop.at + cfg.dispute_window {
            panic_with_error!(&e, Error::DisputeWindowOpen);
        }
        let bond = m.bond_held;
        m.bond_held = 0;
        resolve(&e, &mut m, prop.outcome, "optimistic", 0, 0);
        save_market(&e, &m);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &prop.proposer, &bond);
        prop.outcome
    }

    /// Council ruling on a disputed market. The side that was right gets both bonds.
    pub fn rule(e: Env, id: u64, outcome: Outcome) {
        let cfg = config(&e);
        cfg.admin.require_auth();
        let mut m = load_market(&e, id);
        if m.status != Status::Disputed {
            panic_with_error!(&e, Error::WrongStatus);
        }
        let prop = active_proposal(&e, &m);
        let winner = if outcome == prop.outcome { prop.proposer.clone() } else { prop.disputer.clone().unwrap() };
        let bond = m.bond_held;
        m.bond_held = 0;
        resolve(&e, &mut m, outcome, "council", 0, 0);
        save_market(&e, &m);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &winner, &bond);
    }

    // ---------- payouts ----------

    /// Pay out a resolved position: 1 tUSD per winning share, 0.5 per share if Invalid.
    pub fn redeem(e: Env, user: Address, id: u64) -> i128 {
        user.require_auth();
        let cfg = config(&e);
        let mut m = load_market(&e, id);
        if m.status != Status::Resolved {
            panic_with_error!(&e, Error::WrongStatus);
        }
        let p = load_pos(&e, id, &user);
        let outcome = match m.resolution {
            Resolution::Final(o) => o,
            Resolution::Pending => panic_with_error!(&e, Error::WrongStatus),
        };
        let payout = match outcome {
            Outcome::Yes => p.yes,
            Outcome::No => p.no,
            Outcome::Invalid => (p.yes + p.no) / 2,
        };
        if p.yes == 0 && p.no == 0 {
            panic_with_error!(&e, Error::NothingToClaim);
        }
        save_pos(&e, id, &user, &Position::default());
        m.collateral -= payout;
        save_market(&e, &m);
        if payout > 0 {
            TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &user, &payout);
        }
        Redeemed { id, user, payout }.publish(&e);
        payout
    }

    /// After resolution, move the pool's shares to the creator so they can redeem them.
    pub fn claim_pool(e: Env, id: u64) {
        let mut m = load_market(&e, id);
        m.creator.require_auth();
        if m.status != Status::Resolved {
            panic_with_error!(&e, Error::WrongStatus);
        }
        if m.pool_yes == 0 && m.pool_no == 0 {
            panic_with_error!(&e, Error::NothingToClaim);
        }
        let mut p = load_pos(&e, id, &m.creator);
        p.yes += m.pool_yes;
        p.no += m.pool_no;
        m.pool_yes = 0;
        m.pool_no = 0;
        save_pos(&e, id, &m.creator, &p);
        save_market(&e, &m);
    }

    /// Withdraw the creator's accrued trading fees.
    pub fn claim_creator_fees(e: Env, creator: Address) -> i128 {
        creator.require_auth();
        let cfg = config(&e);
        let mut cs = load_creator(&e, &creator);
        if cs.claimable <= 0 {
            panic_with_error!(&e, Error::NothingToClaim);
        }
        let amount = cs.claimable;
        cs.claimable = 0;
        save_creator(&e, &creator, &cs);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &creator, &amount);
        CreatorClaimed { creator, amount }.publish(&e);
        amount
    }

    /// Admin: send accrued protocol fees to `to`.
    pub fn withdraw_protocol_fees(e: Env, to: Address) -> i128 {
        let cfg = config(&e);
        cfg.admin.require_auth();
        let amount: i128 = e.storage().instance().get(&Key::ProtocolFees).unwrap_or(0);
        if amount <= 0 {
            panic_with_error!(&e, Error::NothingToClaim);
        }
        e.storage().instance().set(&Key::ProtocolFees, &0i128);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &to, &amount);
        amount
    }

    /// Admin: change bond and dispute window (fees and oracles are fixed).
    pub fn set_resolution_params(e: Env, bond: i128, dispute_window: u64) {
        let mut cfg = config(&e);
        cfg.admin.require_auth();
        if bond <= 0 || dispute_window < 60 {
            panic_with_error!(&e, Error::BadInput);
        }
        cfg.bond = bond;
        cfg.dispute_window = dispute_window;
        e.storage().instance().set(&Key::Config, &cfg);
    }

    // ---------- views ----------

    pub fn get_config(e: Env) -> Config {
        config(&e)
    }

    pub fn market_count(e: Env) -> u64 {
        let next: u64 = e.storage().instance().get(&Key::NextId).unwrap_or(1);
        next - 1
    }

    pub fn get_market(e: Env, id: u64) -> Market {
        load_market(&e, id)
    }

    /// Up to `limit` markets starting at id `start` (ids begin at 1).
    pub fn markets(e: Env, start: u64, limit: u32) -> Vec<Market> {
        let mut out = Vec::new(&e);
        let next: u64 = e.storage().instance().get(&Key::NextId).unwrap_or(1);
        let mut id = if start == 0 { 1 } else { start };
        let end = id.saturating_add(limit.min(50) as u64).min(next);
        while id < end {
            if let Some(m) = e.storage().persistent().get::<_, Market>(&Key::Market(id)) {
                out.push_back(m);
            }
            id += 1;
        }
        out
    }

    pub fn price_yes(e: Env, id: u64) -> i128 {
        let m = load_market(&e, id);
        math::price_yes_bps(m.pool_yes, m.pool_no)
    }

    pub fn position(e: Env, id: u64, user: Address) -> Position {
        load_pos(&e, id, &user)
    }

    pub fn creator_stats(e: Env, creator: Address) -> CreatorStats {
        load_creator(&e, &creator)
    }

    pub fn protocol_fees(e: Env) -> i128 {
        e.storage().instance().get(&Key::ProtocolFees).unwrap_or(0)
    }
}

#[cfg(test)]
mod test;

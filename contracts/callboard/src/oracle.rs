//! Price oracles used to settle price markets.
//!
//! Primary: Reflector (SEP-40), `price(asset, timestamp)`, 14 decimals.
//! Cross-check: RedStone adapter, `read_price_history(feed_id, limit)`,
//! 8 decimals, timestamps in milliseconds. RedStone pushes on price moves,
//! so it is only used when it has a reading close enough to the expiry.

use soroban_sdk::{contractclient, contracttype, Env, String, Symbol, Vec, U256};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(soroban_sdk::Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "ReflectorClient")]
#[allow(dead_code)]
pub trait Reflector {
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
    fn resolution(env: Env) -> u32;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RsPriceData {
    pub package_timestamp: u64,
    pub price: U256,
    pub write_timestamp: u64,
}

#[contractclient(name = "RedStoneClient")]
#[allow(dead_code)]
pub trait RedStone {
    fn read_price_history(env: Env, feed_id: String, limit: u32) -> Vec<RsPriceData>;
}

const REDSTONE_TO_REFLECTOR: i128 = 1_000_000; // 10^(14 - 8)
/// RedStone reading must be at most this old at expiry to count.
pub const REDSTONE_MAX_AGE: u64 = 3 * 60 * 60;
/// Reflector reading must be within this many seconds of the expiry slot.
pub const REFLECTOR_MAX_GAP: u64 = 10 * 60;
/// Max allowed gap between the two oracles, in basis points.
pub const MAX_DIVERGENCE_BPS: i128 = 100;

/// Latest RedStone price at or before `at` (seconds), scaled to 14 decimals.
/// Returns (price, timestamp_seconds) or None if the feed is missing.
pub fn redstone_at(e: &Env, redstone: &soroban_sdk::Address, feed: &Symbol, at: u64) -> Option<(i128, u64)> {
    let client = RedStoneClient::new(e, redstone);
    let name = feed_name(e, feed)?;
    let feed_id = String::from_str(e, name);
    let history = match client.try_read_price_history(&feed_id, &20) {
        Ok(Ok(h)) => h,
        _ => return None,
    };
    let mut best: Option<(i128, u64)> = None;
    for p in history.iter() {
        let ts = p.package_timestamp / 1000;
        if ts > at {
            continue;
        }
        let raw: Option<u128> = p.price.to_u128();
        let price = match raw {
            Some(v) if v <= (i128::MAX as u128) / (REDSTONE_TO_REFLECTOR as u128) => {
                (v as i128) * REDSTONE_TO_REFLECTOR
            }
            _ => continue,
        };
        match best {
            Some((_, bts)) if bts >= ts => {}
            _ => best = Some((price, ts)),
        }
    }
    best
}

/// The feeds Callboard price markets may use. Keeping a fixed list means a
/// market creator can't point a market at a feed nobody checks.
pub const FEEDS: [&str; 4] = ["BTC", "ETH", "XLM", "USDC"];

pub fn feed_name(e: &Env, s: &Symbol) -> Option<&'static str> {
    FEEDS.into_iter().find(|f| *s == Symbol::new(e, f))
}

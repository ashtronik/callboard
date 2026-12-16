#![no_std]
//! tUSD: a test dollar for Callboard on Stellar testnet.
//!
//! A plain SEP-41 token (7 decimals) with one extra: `faucet`, which lets any
//! account claim a fixed amount once per cooldown window. It has no value and
//! exists so people can try Callboard without buying anything.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenInterface, Address, Env, MuxedAddress, String,
};

/// 1 tUSD = 10^7 units.
pub const DECIMALS: u32 = 7;
pub const UNIT: i128 = 10_000_000;
/// Amount sent by one faucet claim: 1,000 tUSD.
pub const FAUCET_AMOUNT: i128 = 1_000 * UNIT;
/// Seconds between two faucet claims for the same account.
pub const FAUCET_COOLDOWN: u64 = 60 * 60;

const DAY_IN_LEDGERS: u32 = 17_280;
const BUMP: u32 = 30 * DAY_IN_LEDGERS;
const BUMP_THRESHOLD: u32 = BUMP - DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NegativeAmount = 2,
    InsufficientBalance = 3,
    InsufficientAllowance = 4,
    FaucetCooldown = 5,
    BadExpiration = 6,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    Balance(Address),
    Allowance(Address, Address),
    LastFaucet(Address),
}

#[contracttype]
#[derive(Clone)]
struct AllowanceValue {
    amount: i128,
    live_until_ledger: u32,
}

#[contractevent(topics = ["transfer"], data_format = "single-value")]
struct Transfer {
    #[topic]
    from: Address,
    #[topic]
    to: Address,
    amount: i128,
}

#[contractevent(topics = ["mint"], data_format = "single-value")]
struct Mint {
    #[topic]
    to: Address,
    amount: i128,
}

#[contractevent(topics = ["burn"], data_format = "single-value")]
struct Burn {
    #[topic]
    from: Address,
    amount: i128,
}

#[contractevent(topics = ["approve"], data_format = "vec")]
struct Approve {
    #[topic]
    from: Address,
    #[topic]
    spender: Address,
    amount: i128,
    live_until_ledger: u32,
}

#[contract]
pub struct Tusd;

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP);
}

fn check_amount(e: &Env, amount: i128) {
    if amount < 0 {
        panic_with_error!(e, Error::NegativeAmount);
    }
}

fn read_balance(e: &Env, id: &Address) -> i128 {
    let key = Key::Balance(id.clone());
    match e.storage().persistent().get::<_, i128>(&key) {
        Some(b) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            b
        }
        None => 0,
    }
}

fn write_balance(e: &Env, id: &Address, amount: i128) {
    let key = Key::Balance(id.clone());
    e.storage().persistent().set(&key, &amount);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

fn add_balance(e: &Env, id: &Address, amount: i128) {
    let b = read_balance(e, id);
    write_balance(e, id, b.checked_add(amount).expect("overflow"));
}

fn sub_balance(e: &Env, id: &Address, amount: i128) {
    let b = read_balance(e, id);
    if b < amount {
        panic_with_error!(e, Error::InsufficientBalance);
    }
    write_balance(e, id, b - amount);
}

fn read_allowance(e: &Env, from: &Address, spender: &Address) -> AllowanceValue {
    let key = Key::Allowance(from.clone(), spender.clone());
    match e.storage().temporary().get::<_, AllowanceValue>(&key) {
        Some(a) if a.live_until_ledger >= e.ledger().sequence() => a,
        _ => AllowanceValue { amount: 0, live_until_ledger: 0 },
    }
}

fn spend_allowance(e: &Env, from: &Address, spender: &Address, amount: i128) {
    let a = read_allowance(e, from, spender);
    if a.amount < amount {
        panic_with_error!(e, Error::InsufficientAllowance);
    }
    if amount > 0 {
        let key = Key::Allowance(from.clone(), spender.clone());
        e.storage().temporary().set(
            &key,
            &AllowanceValue { amount: a.amount - amount, live_until_ledger: a.live_until_ledger },
        );
    }
}

fn mint_to(e: &Env, to: &Address, amount: i128) {
    add_balance(e, to, amount);
    Mint { to: to.clone(), amount }.publish(e);
}

#[contractimpl]
impl Tusd {
    pub fn __constructor(e: Env, admin: Address) {
        if e.storage().instance().has(&Key::Admin) {
            panic_with_error!(&e, Error::AlreadyInitialized);
        }
        e.storage().instance().set(&Key::Admin, &admin);
    }

    /// Claim `FAUCET_AMOUNT` once per `FAUCET_COOLDOWN` seconds.
    pub fn faucet(e: Env, to: Address) -> i128 {
        to.require_auth();
        bump_instance(&e);
        let key = Key::LastFaucet(to.clone());
        let now = e.ledger().timestamp();
        if let Some(last) = e.storage().temporary().get::<_, u64>(&key) {
            if now < last.saturating_add(FAUCET_COOLDOWN) {
                panic_with_error!(&e, Error::FaucetCooldown);
            }
        }
        e.storage().temporary().set(&key, &now);
        e.storage().temporary().extend_ttl(&key, DAY_IN_LEDGERS, DAY_IN_LEDGERS);
        mint_to(&e, &to, FAUCET_AMOUNT);
        FAUCET_AMOUNT
    }

    /// Seconds until `who` can claim the faucet again (0 = now).
    pub fn faucet_wait(e: Env, who: Address) -> u64 {
        let now = e.ledger().timestamp();
        match e.storage().temporary().get::<_, u64>(&Key::LastFaucet(who)) {
            Some(last) => last.saturating_add(FAUCET_COOLDOWN).saturating_sub(now),
            None => 0,
        }
    }

    /// Admin mint, used by the deploy script to seed liquidity.
    pub fn mint(e: Env, to: Address, amount: i128) {
        check_amount(&e, amount);
        let admin: Address = e.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        bump_instance(&e);
        mint_to(&e, &to, amount);
    }

    pub fn admin(e: Env) -> Address {
        e.storage().instance().get(&Key::Admin).unwrap()
    }
}

#[contractimpl]
impl TokenInterface for Tusd {
    fn allowance(e: Env, from: Address, spender: Address) -> i128 {
        read_allowance(&e, &from, &spender).amount
    }

    fn approve(e: Env, from: Address, spender: Address, amount: i128, live_until_ledger: u32) {
        from.require_auth();
        check_amount(&e, amount);
        bump_instance(&e);
        if amount > 0 && live_until_ledger < e.ledger().sequence() {
            panic_with_error!(&e, Error::BadExpiration);
        }
        let key = Key::Allowance(from.clone(), spender.clone());
        e.storage().temporary().set(&key, &AllowanceValue { amount, live_until_ledger });
        if amount > 0 {
            let live_for = live_until_ledger - e.ledger().sequence();
            e.storage().temporary().extend_ttl(&key, live_for, live_for);
        }
        Approve { from, spender, amount, live_until_ledger }.publish(&e);
    }

    fn balance(e: Env, id: Address) -> i128 {
        read_balance(&e, &id)
    }

    fn transfer(e: Env, from: Address, to_muxed: MuxedAddress, amount: i128) {
        from.require_auth();
        check_amount(&e, amount);
        bump_instance(&e);
        let to = to_muxed.address();
        sub_balance(&e, &from, amount);
        add_balance(&e, &to, amount);
        Transfer { from, to, amount }.publish(&e);
    }

    fn transfer_from(e: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        check_amount(&e, amount);
        bump_instance(&e);
        spend_allowance(&e, &from, &spender, amount);
        sub_balance(&e, &from, amount);
        add_balance(&e, &to, amount);
        Transfer { from, to, amount }.publish(&e);
    }

    fn burn(e: Env, from: Address, amount: i128) {
        from.require_auth();
        check_amount(&e, amount);
        bump_instance(&e);
        sub_balance(&e, &from, amount);
        Burn { from, amount }.publish(&e);
    }

    fn burn_from(e: Env, spender: Address, from: Address, amount: i128) {
        spender.require_auth();
        check_amount(&e, amount);
        bump_instance(&e);
        spend_allowance(&e, &from, &spender, amount);
        sub_balance(&e, &from, amount);
        Burn { from, amount }.publish(&e);
    }

    fn decimals(_e: Env) -> u32 {
        DECIMALS
    }

    fn name(e: Env) -> String {
        String::from_str(&e, "Callboard Test Dollar")
    }

    fn symbol(e: Env) -> String {
        String::from_str(&e, "tUSD")
    }
}

#[cfg(test)]
mod test;

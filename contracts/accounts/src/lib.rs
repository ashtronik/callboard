#![no_std]
//! Callboard account registry.
//!
//! One record per Callboard user. A user is identified by an opaque 32-byte
//! id (the server derives it from the sign-in identity with a secret pepper,
//! so no email or name ever lands on chain). The record holds:
//! - the user's app wallet (the testnet account Callboard trades from for them),
//! - whether the one-time starting balance was granted,
//! - external wallets the user has proven they control.
//!
//! Rules enforced here, not just in the server:
//! - a user id is registered once, and an app wallet belongs to one user;
//! - the starting grant is marked once;
//! - an external wallet can be linked to at most one account.
//!
//! Only the admin (the Callboard server) writes. Anyone can read.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, BytesN, Env,
    Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const BUMP: u32 = 120 * DAY_IN_LEDGERS;
const BUMP_THRESHOLD: u32 = BUMP - 14 * DAY_IN_LEDGERS;
/// Linked external wallets per account.
pub const MAX_WALLETS: u32 = 5;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyRegistered = 1,
    NotFound = 2,
    AlreadyGranted = 3,
    WalletTaken = 4,
    TooManyWallets = 5,
    NotLinked = 6,
    AppWalletInUse = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UserRecord {
    pub app_wallet: Address,
    pub granted: bool,
    pub created_at: u64,
    pub wallets: Vec<Address>,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    Users,
    User(BytesN<32>),
    /// app wallet or linked external wallet → user id
    Owner(Address),
}

#[contractevent(topics = ["registered"], data_format = "single-value")]
pub struct Registered {
    #[topic]
    pub user: BytesN<32>,
    pub app_wallet: Address,
}

#[contractevent(topics = ["granted"], data_format = "single-value")]
pub struct Granted {
    #[topic]
    pub user: BytesN<32>,
    pub at: u64,
}

#[contractevent(topics = ["linked"], data_format = "single-value")]
pub struct Linked {
    #[topic]
    pub user: BytesN<32>,
    pub wallet: Address,
}

#[contractevent(topics = ["unlinked"], data_format = "single-value")]
pub struct Unlinked {
    #[topic]
    pub user: BytesN<32>,
    pub wallet: Address,
}

#[contract]
pub struct Accounts;

fn admin(e: &Env) -> Address {
    e.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP);
    e.storage().instance().get(&Key::Admin).unwrap()
}

fn load(e: &Env, user: &BytesN<32>) -> UserRecord {
    let key = Key::User(user.clone());
    match e.storage().persistent().get::<_, UserRecord>(&key) {
        Some(r) => {
            e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
            r
        }
        None => panic_with_error!(e, Error::NotFound),
    }
}

fn save(e: &Env, user: &BytesN<32>, r: &UserRecord) {
    let key = Key::User(user.clone());
    e.storage().persistent().set(&key, r);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

fn set_owner(e: &Env, wallet: &Address, user: &BytesN<32>) {
    let key = Key::Owner(wallet.clone());
    e.storage().persistent().set(&key, user);
    e.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP);
}

#[contractimpl]
impl Accounts {
    pub fn __constructor(e: Env, admin: Address) {
        e.storage().instance().set(&Key::Admin, &admin);
        e.storage().instance().set(&Key::Users, &0u32);
    }

    /// Create the account record. Fails if the user or the app wallet exists,
    /// which makes registration a lock for the one-time setup. With
    /// `grant = true` the starting grant is marked in the same step, so the
    /// server pays it exactly once (only the call that registered pays).
    pub fn register(e: Env, user: BytesN<32>, app_wallet: Address, grant: bool) {
        admin(&e).require_auth();
        if e.storage().persistent().has(&Key::User(user.clone())) {
            panic_with_error!(&e, Error::AlreadyRegistered);
        }
        if e.storage().persistent().has(&Key::Owner(app_wallet.clone())) {
            panic_with_error!(&e, Error::AppWalletInUse);
        }
        let now = e.ledger().timestamp();
        let r = UserRecord { app_wallet: app_wallet.clone(), granted: grant, created_at: now, wallets: Vec::new(&e) };
        save(&e, &user, &r);
        set_owner(&e, &app_wallet, &user);
        let n: u32 = e.storage().instance().get(&Key::Users).unwrap_or(0);
        e.storage().instance().set(&Key::Users, &(n + 1));
        Registered { user: user.clone(), app_wallet }.publish(&e);
        if grant {
            Granted { user, at: now }.publish(&e);
        }
    }

    /// Record that the starting balance was paid. Can happen once per user.
    pub fn mark_granted(e: Env, user: BytesN<32>) {
        admin(&e).require_auth();
        let mut r = load(&e, &user);
        if r.granted {
            panic_with_error!(&e, Error::AlreadyGranted);
        }
        r.granted = true;
        save(&e, &user, &r);
        Granted { user, at: e.ledger().timestamp() }.publish(&e);
    }

    /// Link an external wallet the user proved they control (the server checks
    /// a signed challenge first). A wallet can belong to one account only.
    pub fn link_wallet(e: Env, user: BytesN<32>, wallet: Address) {
        admin(&e).require_auth();
        let mut r = load(&e, &user);
        if let Some(owner) = e.storage().persistent().get::<_, BytesN<32>>(&Key::Owner(wallet.clone())) {
            if owner != user || r.app_wallet == wallet || r.wallets.contains(&wallet) {
                panic_with_error!(&e, Error::WalletTaken);
            }
        }
        if r.wallets.len() >= MAX_WALLETS {
            panic_with_error!(&e, Error::TooManyWallets);
        }
        r.wallets.push_back(wallet.clone());
        save(&e, &user, &r);
        set_owner(&e, &wallet, &user);
        Linked { user, wallet }.publish(&e);
    }

    pub fn unlink_wallet(e: Env, user: BytesN<32>, wallet: Address) {
        admin(&e).require_auth();
        let mut r = load(&e, &user);
        let idx = match r.wallets.first_index_of(&wallet) {
            Some(i) => i,
            None => panic_with_error!(&e, Error::NotLinked),
        };
        r.wallets.remove(idx);
        save(&e, &user, &r);
        e.storage().persistent().remove(&Key::Owner(wallet.clone()));
        Unlinked { user, wallet }.publish(&e);
    }

    // ---------- views ----------

    pub fn user(e: Env, user: BytesN<32>) -> UserRecord {
        load(&e, &user)
    }

    pub fn has_user(e: Env, user: BytesN<32>) -> bool {
        e.storage().persistent().has(&Key::User(user))
    }

    /// Which account owns this wallet (app wallet or linked), if any.
    pub fn owner_of(e: Env, wallet: Address) -> Option<BytesN<32>> {
        e.storage().persistent().get(&Key::Owner(wallet))
    }

    pub fn user_count(e: Env) -> u32 {
        e.storage().instance().get(&Key::Users).unwrap_or(0)
    }

    pub fn admin(e: Env) -> Address {
        admin(&e)
    }
}

#[cfg(test)]
mod test;

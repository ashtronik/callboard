#![cfg(test)]
use super::*;
use soroban_sdk::{testutils::Address as _, BytesN, Env};

fn setup() -> (Env, AccountsClient<'static>) {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let id = e.register(Accounts, (admin,));
    let c = AccountsClient::new(&e, &id);
    (e, c)
}

fn uid(e: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(e, &[n; 32])
}

#[test]
fn registers_once_and_grants_once() {
    let (e, c) = setup();
    let u = uid(&e, 1);
    let w = Address::generate(&e);
    c.register(&u, &w, &false);
    assert!(c.has_user(&u));
    assert_eq!(c.user_count(), 1);
    assert_eq!(c.owner_of(&w), Some(u.clone()));
    assert_eq!(c.try_register(&u, &Address::generate(&e), &true).unwrap_err().unwrap(), Error::AlreadyRegistered.into());
    // An app wallet can't back two users.
    assert_eq!(c.try_register(&uid(&e, 2), &w, &true).unwrap_err().unwrap(), Error::AppWalletInUse.into());
    assert!(!c.user(&u).granted);
    c.mark_granted(&u);
    assert!(c.user(&u).granted);
    assert_eq!(c.try_mark_granted(&u).unwrap_err().unwrap(), Error::AlreadyGranted.into());
}

#[test]
fn register_with_grant_marks_it_once() {
    let (e, c) = setup();
    let u = uid(&e, 3);
    c.register(&u, &Address::generate(&e), &true);
    assert!(c.user(&u).granted);
    assert_eq!(c.try_mark_granted(&u).unwrap_err().unwrap(), Error::AlreadyGranted.into());
}

#[test]
fn external_wallet_links_to_one_account_only() {
    let (e, c) = setup();
    let (a, b) = (uid(&e, 1), uid(&e, 2));
    let (wa, wb, ext) = (Address::generate(&e), Address::generate(&e), Address::generate(&e));
    c.register(&a, &wa, &true);
    c.register(&b, &wb, &true);
    c.link_wallet(&a, &ext);
    assert_eq!(c.user(&a).wallets.len(), 1);
    assert_eq!(c.owner_of(&ext), Some(a.clone()));
    // Same wallet again, another account, or someone's app wallet: refused.
    assert_eq!(c.try_link_wallet(&a, &ext).unwrap_err().unwrap(), Error::WalletTaken.into());
    assert_eq!(c.try_link_wallet(&b, &ext).unwrap_err().unwrap(), Error::WalletTaken.into());
    assert_eq!(c.try_link_wallet(&b, &wa).unwrap_err().unwrap(), Error::WalletTaken.into());
    assert_eq!(c.try_link_wallet(&a, &wa).unwrap_err().unwrap(), Error::WalletTaken.into());
    // Unlinking frees it for another account; the account keeps its grant state.
    c.unlink_wallet(&a, &ext);
    assert_eq!(c.owner_of(&ext), None);
    c.link_wallet(&b, &ext);
    assert_eq!(c.owner_of(&ext), Some(b));
    assert_eq!(c.try_unlink_wallet(&a, &ext).unwrap_err().unwrap(), Error::NotLinked.into());
}

#[test]
fn wallet_limit_and_unknown_user() {
    let (e, c) = setup();
    let u = uid(&e, 1);
    c.register(&u, &Address::generate(&e), &true);
    for _ in 0..MAX_WALLETS {
        c.link_wallet(&u, &Address::generate(&e));
    }
    assert_eq!(c.try_link_wallet(&u, &Address::generate(&e)).unwrap_err().unwrap(), Error::TooManyWallets.into());
    assert_eq!(c.try_user(&uid(&e, 9)).unwrap_err().unwrap(), Error::NotFound.into());
    assert_eq!(c.try_mark_granted(&uid(&e, 9)).unwrap_err().unwrap(), Error::NotFound.into());
}

#[test]
#[should_panic]
fn only_admin_writes() {
    let e = Env::default();
    let admin = Address::generate(&e);
    let id = e.register(Accounts, (admin,));
    let c = AccountsClient::new(&e, &id);
    // No auth mocked: register must fail.
    c.register(&uid(&e, 1), &Address::generate(&e), &true);
}

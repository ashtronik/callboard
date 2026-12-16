#![cfg(test)]
use super::*;
use soroban_sdk::{testutils::{Address as _, Ledger}, Env};

fn setup() -> (Env, TusdClient<'static>, Address) {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let id = e.register(Tusd, (admin.clone(),));
    let c = TusdClient::new(&e, &id);
    (e, c, admin)
}

#[test]
fn faucet_gives_once_per_cooldown() {
    let (e, c, _) = setup();
    let u = Address::generate(&e);
    assert_eq!(c.faucet(&u), FAUCET_AMOUNT);
    assert_eq!(c.balance(&u), FAUCET_AMOUNT);
    assert!(c.try_faucet(&u).is_err());
    assert_eq!(c.faucet_wait(&u), FAUCET_COOLDOWN);
    e.ledger().with_mut(|l| l.timestamp += FAUCET_COOLDOWN);
    assert_eq!(c.faucet_wait(&u), 0);
    c.faucet(&u);
    assert_eq!(c.balance(&u), 2 * FAUCET_AMOUNT);
}

#[test]
fn transfer_and_allowance() {
    let (e, c, _) = setup();
    let a = Address::generate(&e);
    let b = Address::generate(&e);
    let s = Address::generate(&e);
    c.faucet(&a);
    c.transfer(&a, &MuxedAddress::from(b.clone()), &(10 * UNIT));
    assert_eq!(c.balance(&b), 10 * UNIT);
    assert!(c.try_transfer(&b, &MuxedAddress::from(a.clone()), &(11 * UNIT)).is_err());
    let exp = e.ledger().sequence() + 100;
    c.approve(&a, &s, &(5 * UNIT), &exp);
    c.transfer_from(&s, &a, &b, &(3 * UNIT));
    assert_eq!(c.allowance(&a, &s), 2 * UNIT);
    assert!(c.try_transfer_from(&s, &a, &b, &(3 * UNIT)).is_err());
    assert!(c.try_transfer(&a, &MuxedAddress::from(b.clone()), &-1).is_err());
}

#[test]
fn admin_mint_and_metadata() {
    let (e, c, admin) = setup();
    let u = Address::generate(&e);
    c.mint(&u, &(7 * UNIT));
    assert_eq!(c.balance(&u), 7 * UNIT);
    assert_eq!(c.admin(), admin);
    assert_eq!(c.decimals(), 7);
    assert_eq!(c.symbol(), String::from_str(&e, "tUSD"));
}

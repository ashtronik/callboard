//! Fixed-product market maker (FPMM) math for binary markets.
//!
//! The pool holds `y` YES shares and `n` NO shares. One unit of collateral
//! mints one complete set (1 YES + 1 NO). Trades keep `y * n` from going
//! down; every rounding step favours the pool.
//!
//! Price of YES = n / (y + n).

pub const BPS: i128 = 10_000;

fn ceil_div(a: i128, b: i128) -> i128 {
    let q = a / b;
    if a % b != 0 { q + 1 } else { q }
}

/// Integer square root, rounded up.
pub fn ceil_sqrt(v: i128) -> i128 {
    if v <= 0 {
        return 0;
    }
    let v = v as u128;
    // Newton iteration from a power-of-two guess above the root.
    let mut x: u128 = 1u128 << ((128 - v.leading_zeros()) / 2 + 1);
    loop {
        let y = (x + v / x) / 2;
        if y >= x {
            break;
        }
        x = y;
    }
    // x is floor(sqrt(v)) here.
    let r = if x * x < v { x + 1 } else { x };
    r as i128
}

/// Shares received for putting `x` collateral (after fees) into the outcome
/// whose pool reserve is `buy_r`; `other_r` is the opposite reserve.
/// Returns (shares_out, new_buy_r, new_other_r).
pub fn buy(buy_r: i128, other_r: i128, x: i128) -> (i128, i128, i128) {
    let k = buy_r.checked_mul(other_r).expect("overflow");
    let other_after = other_r + x;
    let buy_after = ceil_div(k, other_after);
    let out = buy_r + x - buy_after;
    (out, buy_after, other_after)
}

/// Collateral released (before fees) when selling `s` shares of the outcome
/// whose reserve is `sell_r`. Solves (sell_r + s - r)(other_r - r) = k for
/// the smaller root r, rounded down.
/// Returns (r, new_sell_r, new_other_r).
pub fn sell(sell_r: i128, other_r: i128, s: i128) -> (i128, i128, i128) {
    let b = sell_r + s + other_r;
    let disc = b
        .checked_mul(b)
        .expect("overflow")
        .checked_sub(4i128.checked_mul(s).expect("overflow").checked_mul(other_r).expect("overflow"))
        .expect("overflow");
    let mut r = (b - ceil_sqrt(disc)) / 2;
    if r < 0 {
        r = 0;
    }
    let k = sell_r * other_r;
    // Guard against rounding: never let the product fall.
    while r > 0 && (sell_r + s - r) * (other_r - r) < k {
        r -= 1;
    }
    (r, sell_r + s - r, other_r - r)
}

/// YES price in basis points.
pub fn price_yes_bps(y: i128, n: i128) -> i128 {
    if y + n == 0 {
        return 5_000;
    }
    n * BPS / (y + n)
}

/// Pool reserves for a seed of `s` sets opened at `yes_bps` probability.
/// Returns (pool_yes, pool_no, creator_yes, creator_no): the shares not put
/// in the pool go to the creator, so every set stays fully backed.
pub fn seed(s: i128, yes_bps: i128) -> (i128, i128, i128, i128) {
    if yes_bps == 5_000 {
        return (s, s, 0, 0);
    }
    if yes_bps > 5_000 {
        // n = s, y = s * (1 - p) / p
        let y = s * (BPS - yes_bps) / yes_bps;
        (y, s, s - y, 0)
    } else {
        // y = s, n = s * p / (1 - p)
        let n = s * yes_bps / (BPS - yes_bps);
        (s, n, 0, s - n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sqrt_rounds_up() {
        assert_eq!(ceil_sqrt(0), 0);
        assert_eq!(ceil_sqrt(1), 1);
        assert_eq!(ceil_sqrt(15), 4);
        assert_eq!(ceil_sqrt(16), 4);
        assert_eq!(ceil_sqrt(17), 5);
        let big: i128 = 3_000_000_000_000_000;
        assert_eq!(ceil_sqrt(big * big), big);
        assert_eq!(ceil_sqrt(big * big + 1), big + 1);
    }

    #[test]
    fn buy_keeps_product_and_moves_price() {
        let (y, n) = (1_000_0000000i128, 1_000_0000000i128);
        let (out, y2, n2) = buy(y, n, 100_0000000);
        assert!(y2 * n2 >= y * n);
        assert!(out > 100_0000000); // more than 1 share per dollar at 50%
        assert!(price_yes_bps(y2, n2) > 5_000);
    }

    #[test]
    fn sell_reverses_buy_without_profit() {
        let (y, n) = (1_000_0000000i128, 1_000_0000000i128);
        let x = 250_0000000;
        let (out, y2, n2) = buy(y, n, x);
        let (r, y3, n3) = sell(y2, n2, out);
        assert!(r <= x);
        assert!(x - r < 10); // only rounding dust lost
        assert!(y3 * n3 >= y * n);
    }

    #[test]
    fn seed_matches_requested_odds() {
        let s = 1_000_0000000i128;
        let (y, n, cy, cn) = seed(s, 7_000);
        assert_eq!(n, s);
        assert_eq!(cy, s - y);
        assert_eq!(cn, 0);
        let p = price_yes_bps(y, n);
        assert!((p - 7_000).abs() <= 1);
        let (y, n, cy, cn) = seed(s, 2_500);
        assert_eq!(y, s);
        assert_eq!(cy, 0);
        assert_eq!(cn, s - n);
        assert!((price_yes_bps(y, n) - 2_500).abs() <= 1);
    }
}

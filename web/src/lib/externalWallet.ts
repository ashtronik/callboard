// External Stellar wallets (Varial/Freighter, xBull, Albedo, Lobstr, Hana,
// Rabet, …) through Stellar Wallets Kit. The kit is loaded only when someone
// connects, so it doesn't slow down the first page load.
import { ApiError } from './account'
import { config } from './config'

const KEY = 'callboard.external.wallet'

type Kit = typeof import('@creit.tech/stellar-wallets-kit/sdk').StellarWalletsKit
let kitPromise: Promise<Kit> | null = null

async function kit(): Promise<Kit> {
  if (!kitPromise) {
    kitPromise = (async () => {
      const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
        import('@creit.tech/stellar-wallets-kit/sdk'),
        import('@creit.tech/stellar-wallets-kit/modules/utils'),
        import('@creit.tech/stellar-wallets-kit/types'),
      ])
      // Follows the app's configured network, so a mainnet build needs no code change.
      const network = (Object.values(Networks) as string[]).includes(config.networkPassphrase)
        ? (config.networkPassphrase as (typeof Networks)[keyof typeof Networks])
        : Networks.TESTNET
      StellarWalletsKit.init({ modules: defaultModules(), network, authModal: { showInstallLabel: true } })
      return StellarWalletsKit
    })()
  }
  return kitPromise
}

export interface ExternalWallet {
  address: string
}

/** Opens the wallet picker and returns the chosen account. */
export async function connectExternal(): Promise<ExternalWallet> {
  const k = await kit()
  const { address } = await k.authModal()
  localStorage.setItem(KEY, address)
  return { address }
}

/** The previously connected wallet, if the user hasn't disconnected it. */
export function savedExternal(): ExternalWallet | null {
  const address = localStorage.getItem(KEY)
  return address ? { address } : null
}

export async function disconnectExternal() {
  localStorage.removeItem(KEY)
  if (kitPromise) await (await kit()).disconnect().catch(() => {})
}

/** Signs a transaction XDR with the external wallet, unless we know it is set to another network. */
export async function signWithExternal(xdr: string, address: string): Promise<string> {
  const k = await kit()
  // Some wallets can't tell their network, and one that never answers must not block the bet.
  const network = await Promise.race([externalNetwork(), new Promise<null>((r) => setTimeout(() => r(null), 3_000))])
  if (network && network !== config.networkPassphrase) throw new ApiError('Your wallet is not on Testnet, so nothing was sent. Switch it to Testnet, then try again.', 409, 'wrong_network')
  const { signedTxXdr } = await k.signTransaction(xdr, { networkPassphrase: config.networkPassphrase, address })
  return signedTxXdr
}

/** The network the wallet is set to, to warn if it isn't testnet. */
export async function externalNetwork(): Promise<string | null> {
  try {
    return (await (await kit()).getNetwork()).networkPassphrase
  } catch {
    return null
  }
}

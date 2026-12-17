import type { Address } from "viem";

export const CELO_CHAIN_ID = 42220;
export const WARS: Address = "0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D";
export const USDT: Address = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
/** Registered in Celo's FeeCurrencyDirectory: the agent pays its gas through it. */
export const USDT_FEE_ADAPTER: Address = "0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72";
export const POOL: Address = "0x5D8ef8B839be522b9E3d60a51EDB5837CD0b2391";
export const POOL_FEE = 100;
/** Official UniswapV3Factory on Celo: the pool must be the one it returns. */
export const UNISWAP_V3_FACTORY: Address = "0xAfE208a311B21f13EF87E33A90049fC17A7acDEc";
/** `Fund.TWAP_WINDOW`, in seconds. */
export const TWAP_WINDOW = 1800;

export const AGENT_ADDRESS: Address = "0x6BE3c1eB63A4edbc6C23c281F93F81B14eF3a671";
export const FUND_FACTORY: Address = "0xdF3B0d9edCA58Aac7c9Db4F2931f3559daf82020";
export const FUND_FACTORY_BLOCK = 79_659_548n;
export type FundVersion = 1 | 2;
export type Factory = { address: Address; block: bigint; version: FundVersion };
/** `FundFactoryV2.feeRecipient`: TesorerIA's own account. */
export const FEE_RECIPIENT: Address = "0x5Dc9C76C6999C6C604b3D91C040D17b125ca4581";
export const FUND_FACTORY_V2: Address = "0x1337a61CF7fDeF412E04894FE705d4341878d4d3";
export const FUND_FACTORY_V2_BLOCK = 83_102_288n;
export const FACTORIES: readonly Factory[] = [
  { address: FUND_FACTORY, block: FUND_FACTORY_BLOCK, version: 1 },
  { address: FUND_FACTORY_V2, block: FUND_FACTORY_V2_BLOCK, version: 2 },
];
/** Its `factory()` is UNISWAP_V3_FACTORY. */
export const UNISWAP_V3_QUOTER: Address = "0x82825d0554fA07f7FC52Ab63c961F330fdEFa8E8";
export const USD_ARS_FEED: Address = "0x9eb8a54d0590798880C665C7A6d51B95f4078Ad7";
export const USDT_USD_FEED: Address = "0x5e37AF40A7A344ec9b03CCD34a250F3dA9a20B02";
export const IDENTITY_REGISTRY: Address = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
export const BLOCKSCOUT_API = "https://celo.blockscout.com/api";

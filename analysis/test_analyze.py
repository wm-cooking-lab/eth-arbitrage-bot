import unittest

import pandas as pd

from analyze import best_gaps, summarise_gaps, summarise_simulations


def prices(*rows):
    return pd.DataFrame(rows, columns=["block_number", "pair", "dex", "price"])


class AnalyzeTest(unittest.TestCase):
    def test_direction_and_fees(self):
        best = best_gaps(prices((1, "USDC/WETH", "uniswap-v2", 100.0), (1, "USDC/WETH", "uniswap-v3-500", 101.0)))
        self.assertEqual(len(best), 1)
        self.assertEqual(best.loc[0, "dex_buy"], "uniswap-v2")
        self.assertAlmostEqual(best.loc[0, "gap_pct"], 1.0)
        self.assertAlmostEqual(best.loc[0, "after_fees_pct"], 0.65)

    def test_blocks_and_pairs_are_not_mixed(self):
        best = best_gaps(
            prices(
                (1, "USDC/WETH", "uniswap-v2", 100.0),
                (2, "USDC/WETH", "uniswap-v3-500", 200.0),
                (2, "USDC/WBTC", "uniswap-v2", 300.0),
            )
        )
        self.assertTrue(best.empty)

    def test_share_of_blocks_above_fees(self):
        summary = summarise_gaps(
            best_gaps(
                prices(
                    (1, "USDC/WETH", "uniswap-v2", 100.0),
                    (1, "USDC/WETH", "uniswap-v3-500", 101.0),
                    (2, "USDC/WETH", "uniswap-v2", 100.0),
                    (2, "USDC/WETH", "uniswap-v3-500", 100.1),
                )
            )
        )
        self.assertEqual(summary.loc[0, "blocks"], 2)
        self.assertEqual(summary.loc[0, "blocks_above_fees_pct"], 50.0)

    def test_simulations_ignore_version_1_rows(self):
        rows = pd.DataFrame(
            {"pair": ["USDC/SHIB"] * 3, "spread_pct": [0.3, 0.3, 0.1], "net_profit": [-50.0, 2.0, None]}
        )
        summary = summarise_simulations(rows)
        self.assertEqual(summary.loc[0, "simulations"], 2)
        self.assertEqual(summary.loc[0, "profitable"], 1)


if __name__ == "__main__":
    unittest.main()

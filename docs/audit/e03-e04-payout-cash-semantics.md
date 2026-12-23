# E-03 / E-04 · accepted payout and cash semantics

This document records the previously accepted semantics and their limits. It is not a claim that every consumer has been updated; verify field propagation and CI before treating the implementation as complete.

## Canonical meanings

- `avgAssumedPaidNetPayoutUsd` is the per-run mean of accumulated **net trader payout receipts assumed paid** under the ordinary Monte Carlo eligibility convention. It is not gross withdrawal, trading P&L, account equity, or observed external cash.
- `avgGrossPayoutsReceivedUsd` is a deprecated compatibility alias only. Its historical payload is net payout dollars; the legacy name must not be presented as gross.
- `payoutReceiptAssumption` and `cashAccountingDisclosure` are machine-readable metadata that must travel with results.
- `realizedPayoutUsd` is an explicit net payout receipt. Lifecycle accounting debits the account by the corresponding gross withdrawal after applying the contract split and configured transfer fee.
- `realizedCashInflowUsd` represents non-payout external cash. It must not be classified as a payout. Trading-account balance/equity and P&L are separate from external cash.

## Accepted constraints

A payout opportunity is not cash. Eligibility-triggered Monte Carlo receipts are an assumption, not observed transfers. Lifecycle validation rejects negative/non-finite payout receipts and conflicting payout-status inputs; it must not double-count the same event as both an aggregate inflow and a payout.

Where aggregate cash inflows lack transaction identity, duplicate aggregate inflows cannot be reliably detected. That limitation remains explicit; the simulator does not claim transaction-level deduplication. Legacy saved scenarios must remain readable, and additive canonical fields must not silently reinterpret persisted values.

Unmodeled reset/repurchase costs, financing, taxes, currency conversion, and other absent cost inputs remain excluded. Passing tests is not contractual verification, economic calibration, external validation, or authorization for real-money execution.

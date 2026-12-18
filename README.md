# Pocket

[![Pocket: company-card control for the teams banks left out](docs/deck/slides/cover.png)](docs/deck/Pocket-pitch-deck.pdf)

**Company-card control for the teams banks left out.** Team spending budgets on Fiber Network, run by an AI finance controller.

**Live app:** https://pocket-fiber.vercel.app (Fiber testnet, running 24/7) · **Demo video (95s):** [pocket-demo.mp4](https://github.com/imprint-hash/pocket/releases/download/demo-video/pocket-demo.mp4) · **Pitch deck:** [10 slides (PDF)](docs/deck/Pocket-pitch-deck.pdf)

**Fits the brief's areas:** **regional and cross-border payments** (teams and freelancers in any country, budgets moved in seconds at near-zero fees, no bank or US entity needed) and **merchant commerce** (teammates pay any seller who sends a Fiber invoice, routed over the public network).

## The pitch

- **The problem.** A 12-person remote team either spends from one shared wallet (anyone can spend anything, nobody knows who spent what) or waits on the founder for every payment, around 40 a month.
- **Who's left out.** Ramp and Brex fixed this with per-employee cards, limits and approvals, and built $10B+ companies doing it. But they need a US entity and a US bank. Small remote, cross-border and crypto-native teams are stuck with the shared wallet.
- **Who we serve first.** Remote creative and Web3 agencies of 5 to 30 people that already hold money on-chain and pay software, ads, travel and freelancers in other countries every week.
- **The product.** Every teammate gets a budget that is a Fiber channel, so the network itself caps it. Every spend is held first in a hold invoice. Hard rules run, then an AI controller approves the routine in seconds and holds the unusual with a plain reason. The founder taps Approve (the seller is paid) or Decline (the money flows back).
- **The moment that sells it.** Kofi expensed a 1,400 CKB "weekend dinner with friends" as Uber travel. Every rule passed. The AI still caught it as personal and held it. One tap on Decline and the money was back in his budget, because it was locked, never spent.
- **Why it has to be Fiber.** A card limit is a bank's promise; a Pocket budget is a channel. Overspend can't route, approval doesn't mean charge-then-claw-back, payments settle in seconds at near-zero fees, and any team in any country can join and pay anyone who sends a Fiber invoice.
- **Go to market.** Nervos ecosystem teams as the first design partners, then Web3 agency and freelancer communities, DAO and hackathon teams, and wallet, on-ramp and accountant partners. Five-minute onboarding: fund the treasury, pick a template, invite teammates by link.
- **Business model.** $8 per seat, $49 a month for the AI controller, 0.5% on seller payments: about $270 a month for a 15-person team, cheaper than one hour a week of a finance assistant.
- **Where we are.** Working end to end on Fiber testnet, with every payment hash below. Not yet tested with real teams: 15 founder interviews and 10 design-partner teams in 90 days are the next milestone.

## Where the money lives and how it flows

**Pocket never holds the money.** The company's funds sit in the company's own treasury Fiber node; each teammate's budget is their side of a channel from that treasury. Pocket runs the rules, the AI and the approvals, and keeps the hold secrets only until a decision is made.

```mermaid
flowchart LR
  subgraph IN["1 · Money in"]
    A["Client payments already<br/>in stablecoins or CKB"]
    B["Bank transfer or card<br/>via on-ramp partner"]
  end
  T["Company treasury<br/>(own Fiber node, stablecoins)"]
  subgraph BUD["2 · Budgets"]
    D["Ada's budget<br/>= her channel"]
    K["Kofi's budget<br/>= his channel"]
  end
  H{"3 · Every spend held<br/>rules → AI → founder"}
  subgraph OUT["4 · Money out"]
    S["Any seller with a<br/>Fiber invoice"]
    L["Lightning merchants<br/>via Cross-Chain Hub"]
    F["Fiat-only sellers and<br/>local bank cash-out<br/>via off-ramp partner"]
  end
  A --> T
  B --> T
  T -- "keysend budget" --> D
  T -- "keysend budget" --> K
  D --> H
  K --> H
  H -- "approve" --> S
  H -- "approve" --> L
  H -- "approve" --> F
  H -. "decline: hold cancelled,<br/>money flows back" .-> D
```

**The roadmap for money, step by step:**

| Phase | Money in | Held as | Money out | Status |
|---|---|---|---|---|
| **Now (testnet)** | Faucet CKB into the treasury node | CKB in Fiber channels | Any node with a Fiber invoice, over the public network | **Working**, every payment hash in [Proof](#proof-on-fiber-testnet) |
| **1 · Stable budgets** (months 1–2) | Stablecoins the agency's clients already pay them in | **Stablecoins on Fiber** (e.g. RUSD), so a 500 budget is 500 dollars, not a moving CKB price | Sellers and freelancers who accept Fiber invoices | Next build |
| **2 · Local money in and out** (month 3, mainnet pilot) | Bank transfer or card through an **on-ramp partner** straight into the treasury | Stablecoins on Fiber | **Off-ramp partner** pays fiat-only sellers and lets the founder cash unused funds out to the company's bank, in the local currency | Partnerships, part of [go-to-market](#product-market-fit-and-go-to-market) |
| **3 · Pay anywhere** (after pilot) | Same | Same | **Lightning merchants** through Fiber's Cross-Chain Hub; month-end export to Xero / QuickBooks | Roadmap |

**What stays the same in every phase:** budgets are channel balances the network enforces, every spend is held until rules, AI or the founder approve, a decline returns the money instantly, and every payment leaves a Fiber receipt. **Honest gap today:** fiat on- and off-ramps are partner integrations we haven't built yet; Pocket currently moves money that is already on Fiber.

## Quick access

| To check... | Go here |
|---|---|
| **Try it, no setup** | [pocket-fiber.vercel.app](https://pocket-fiber.vercel.app), then the [60-second walkthrough](#try-it-in-60-seconds-for-judges) |
| **Demo video (95s)** | [pocket-demo.mp4](https://github.com/imprint-hash/pocket/releases/download/demo-video/pocket-demo.mp4) |
| **Pitch deck (10 slides)** | [`docs/deck/Pocket-pitch-deck.pdf`](docs/deck/Pocket-pitch-deck.pdf) |
| **The use case** | [A remote team that can't get a company card](#the-use-case-a-remote-team-that-cant-get-a-company-card) |
| **It's real on Fiber** | [Proof table: payment hashes and channel funding txs](#proof-on-fiber-testnet) |
| **Who we serve and how we reach them** | [Who it's for](#who-its-for) · [Go-to-market](#product-market-fit-and-go-to-market) |
| **What's real vs simulated** | [Real and simulated](#what-is-real-and-what-is-simulated) |

## The use case: a remote team that can't get a company card

Northwind is a 12-person design studio. The founder is in one country, the designers in three others, the sales lead travels. Every week the team needs to pay for things: a Figma seat for a new hire, an Uber to a client, a Google Ads push, a freelance illustrator, a print run.

**Today they have two bad options:**

- **One shared wallet or card.** Anyone can spend anything. Nobody knows who spent what until the founder goes through the history at month end, and one mistake or one leaked card can drain the account.
- **The founder pays everything.** Every small purchase becomes a message: "can you pay this?". The founder is the bottleneck for 40 payments a month, and the team waits.

**The tools that fix this aren't open to them.** Ramp and Brex solved it for US companies: each employee gets a card with a limit, a manager approves the odd ones, and software does the bookkeeping. But those cards need a US entity and a US bank, and fees and settlement delays make paying people across borders slow and costly. Millions of small, remote, cross-border and crypto-native teams are left with the shared wallet.

**With Pocket:**

| Moment | What happens | Why Fiber |
|---|---|---|
| Monday, the founder sets budgets | Ada (Design) gets 5,000, Kofi (Sales) gets 3,000 | Each budget is a Fiber channel; the network itself won't route more |
| Ada buys a Figma seat, 300 | Approved by the AI in about 3 seconds, the seller is paid | Instant, near-zero-fee payment |
| Kofi expenses a "weekend dinner with friends" as Uber, 1,400 | Every rule passes, but the AI flags it as personal and holds it. The founder taps Decline, and the money is back in Kofi's budget | A hold invoice locks the money without spending it, so a "no" costs nothing |
| Kofi tries a 9,000 ad push | Refused before anything moves | The cap lives in the channel, not in an app setting |
| Ada pays a freelancer in another country who sent a Fiber invoice | Held for approval, then paid across the public Fiber network | Pay anyone on Fiber, no bank, no borders |
| Friday | Pocket explains the week in plain English and suggests moving Kofi's unused budget | Budget moves are instant payments |

**The result:** the founder only sees the handful of payments that need a human. Everything routine is approved in seconds with a receipt, nothing can overspend, and a "no" never leaves money stuck with a seller. That is company-card control without a bank, a card, or a country requirement, and it only works this way because Fiber gives us instant payments, hold invoices and channel caps.

## Try it in 60 seconds (for judges)

Open **https://pocket-fiber.vercel.app**. One page shows the founder's dashboard and, on the right, a "Pay as a teammate" panel standing in for a teammate's phone. Every button below makes real Fiber testnet payments; watch the **Payment journey** rope at the top follow each one.

1. **Routine** → **Pay with Pocket.** Ada pays 300 CKB to Figma. Rules pass, the AI approves, the seller is paid in about 3 seconds. The rope runs to *Seller paid*.
2. **Looks off** → **Pay.** Kofi pays 1,400 CKB to Uber for "Weekend dinner with friends". Every rule passes, but the AI holds it as personal. It appears under **Needs you** with an *AI noticed* chip. Click **Decline**: the hold is cancelled and the money is back in Kofi's budget.
3. **New seller** → **Pay.** A rule holds a first payment to an unknown seller. Click **Approve**: the seller is paid.
4. **Over budget** → **Pay.** Kofi tries 9,000 CKB with a 3,000 budget. The Fiber node itself refuses to route it. Nothing moves.
5. **Adjust budget** (Team budgets) → turn the dial → **Set budget.** The top-up or take-back is an instant Fiber payment.
6. **Paste a Fiber invoice** from any node on the public testnet: Pocket holds it, you approve, and it is paid across the public network through `bottle.fiber.channel`.

## Proof on Fiber testnet

Real payments from the demo run (payment hashes from our `fnn` v0.10.1 nodes, shown as receipts in the app's Activity table):

| Flow | Result | Fiber payment hash(es) |
|---|---|---|
| AI-approved spend (Ada → Figma, 300 CKB) | hold settled, seller paid | hold `0x1cce83b3…2cdb8e` → seller `0xc78c29f5…aff7e1` |
| AI hold, founder declines (Kofi → Uber, 1,400 CKB) | hold cancelled, budget restored | `0x994a9bdb…5bff7ad` |
| Overspend (Kofi → Google Ads, 9,000 CKB) | refused by the node: "Insufficient balance: max outbound liquidity" | `0xe38511bf…0ca624` (never sent) |
| Pasted invoice from a node on another machine (25 CKB) | held, approved, routed via `bottle.fiber.channel`, fee 0.025 CKB | hold `0x322027af…87fe2c` → seller `0x60817b1b…674853` |
| Seller unreachable after approval (Ada → PrintCo, 200 CKB) | automatic keysend refund to the teammate | hold `0x4bc06165…eaaf6` → refund `0x22d34d0e…4c6` |

Channel funding transactions on CKB testnet (open in the [testnet explorer](https://testnet.explorer.nervos.org)):

| Channel | Funding tx |
|---|---|
| Treasury ↔ Ada (19,900 CKB) | [`0xcf83ddc6…86b401`](https://testnet.explorer.nervos.org/transaction/0xcf83ddc65313c3fccd6c553b633f686f49227c20fc106a6694635cd1de86b401) |
| Treasury ↔ Kofi (19,900 CKB) | [`0x6fb1c168…120446`](https://testnet.explorer.nervos.org/transaction/0x6fb1c168e7288500bf9f12e171f89799970688f20aa7beb79df546868b120446) |
| Treasury ↔ test seller (29,900 CKB) | [`0x1ad6c721…caa41c`](https://testnet.explorer.nervos.org/transaction/0x1ad6c721c0606203eed9375c4abb8bb9dc156fa15b18e39e16e5c5782ccaa41c) |
| Treasury ↔ `bottle.fiber.channel`, public (3,000 CKB) | [`0x13084ef4…68e960`](https://testnet.explorer.nervos.org/transaction/0x13084ef4710326b53218f4ea1210037b03a5849fdec5249780fcdba9bd68e960) |

Node public keys: treasury `037465ec…a4f5`, Ada `027db31d…043f`, Kofi `031fc01a…0751`, test seller `02c6efc0…76e9`.

## How the money and the decisions work (short version)

- **Budget = channel balance.** The treasury opens a channel to each teammate and keysends their budget. The only way out of a teammate's node is that channel, so their node cannot send more than its side of it.
- **Every spend is a hold.** The teammate pays a *hold invoice* created by the treasury (hash only). Pocket keeps the preimage. Status `Received` = money locked, nobody has it yet.
- **Approve** = `settle_invoice` with the preimage, then the treasury pays the seller. If the seller can't be paid, Pocket refunds the teammate by keysend. **Decline** = `cancel_invoice`, the money flows back.
- **Decisions, two layers.** (1) Hard rules in code: AI approval limit, the team's categories, first payment to a new seller, night hours, repeated payments to one seller. Any rule → held for the founder. (2) If every rule passes, the AI (Gemini) reviews the note, seller, role and usual amounts, and can only *hold*, never approve something a rule blocked. Every hold is labelled **Rule** or **AI noticed** with its reason, and every decision is logged.
- **Who holds what.** Treasury node: company key and all preimages (only it can approve or decline). Teammate node: its own key, can only start payments up to its channel. Pocket server: RPC access, runs rules + AI. **Honest limit:** in this demo the teammate nodes run on our server; in production each runs on the teammate's phone (fiber-js), so only they can start a payment. Full detail in [Who holds what](#who-holds-what-security-and-custody) below.

## The problem

Every growing team hits the same wall. Someone needs to pay for a Figma seat, an Uber to a client or an ad campaign. Founders have two bad choices:

- **Share the company card.** Nobody knows who spent what until the statement arrives, and one mistake or leaked card can empty the account.
- **Approve everything by hand.** The founder becomes the bottleneck for every small payment, and finance work eats the evenings.

Ramp and Brex built multi-billion-dollar businesses selling company cards with limits and approvals. But their limits are bank software, they need a US entity and a bank, and they don't work for the millions of small teams, remote teams and crypto-native companies that already hold money on-chain.

## The solution

Pocket gives every teammate their own spending budget, and an AI controller runs those budgets for the founder.

- **Each budget is a Fiber channel.** The channel's balance is the budget, so it cannot be overspent. The network refuses the payment, not our software.
- **Every payment is held first.** When a teammate pays, the money is locked in a Fiber hold invoice. Nothing reaches the seller yet.
- **The AI controller decides in seconds.** Routine, in-policy spending is approved and the seller is paid. Anything unusual (a new seller, over the AI's limit, outside the team's categories, at night, or repeated payments) is held for the founder with a one-line reason.
- **The founder taps Approve or Decline.** Approve releases the payment to the seller. Decline cancels the hold and the money goes straight back into the teammate's budget.
- **Budgets move in seconds.** Top up, take back unused money, or move budget from one team to another, all as instant Fiber payments.
- **Pocket explains the week** in plain English and suggests moves ("Kofi is nearly out while Ada has 4,000 unused").

**Safety by design.** The AI only approves when every hard rule passes. Those rules run in code, so the AI cannot be talked past them, and the channel cap means even a wrong decision can never spend more than the budget.

## Who it's for

**First customer:** remote creative and Web3 agencies of 5 to 30 people that already hold money on-chain (clients pay them in crypto or stablecoins) and pay many small things every week: software seats, ads, travel, print runs and freelancers in other countries. They feel the shared-wallet pain weekly, and corporate cards aren't open to them (no US entity, teammates in several countries).

**Then:** any small business that wants company-card control without a bank, and teams whose AI agents need a budget a human can trust, using the same caps and controller.

## Market research

- **Spend management is proven.** Ramp (valued above $10B) and Brex show businesses pay for limits, approvals and automatic bookkeeping. Ramp's main pitch is now "AI finance automation".
- **Crypto company spending is growing fast.** Stablecoin-linked card spending reached about $4.5B in 2025, up 673% from 2024 (McKinsey and Artemis data). Visa runs 130+ stablecoin card programs and expects that to double in 2026. Reap and PhotonPay sell stablecoin corporate cards with limits.
- **Where Pocket wins.** A card limit is a promise from a bank; a Pocket budget is a Fiber channel, so overspending isn't blocked by a rule, it simply can't route. Money waiting for approval is locked on the network, not spent and then clawed back. And the finance manager never sleeps: Pocket's AI approves the routine in seconds, holds the odd ones with a plain reason, and moves budgets between teams instantly at near-zero fees. Company-card control, without the bank, the card or the month-end chase.

## Product-market fit and go-to-market

**Why they'll switch:** today their choice is a shared wallet (no control) or a founder who pays everything (no speed). Pocket gives both control and speed, and the founder only touches the few payments that need a human.

**Reach (where these teams already are):**
1. **Nervos ecosystem teams and grant recipients** as the first design partners: they hold CKB today and already use Fiber.
2. **Web3 agency and freelancer communities** and job boards, where these teams hire and pay contractors.
3. **Hackathon and DAO teams** that need to split and control prize or treasury money.
4. **Partners:** wallets and on-ramps (fund the treasury from a bank transfer), and crypto-friendly accountants who recommend tools to their clients.

**Onboard (target: five minutes):**
1. The founder signs in and funds the treasury with stablecoins or CKB.
2. Picks a template ("Agency", "Startup") that sets categories and the AI limit.
3. Invites teammates with a link.
4. The teammate opens the link on their phone; their wallet opens its budget channel and the first budget lands in seconds.

**Engage (the weekly loop):** budgets refresh every Monday; routine payments are approved instantly with a receipt; on Friday Pocket explains the week and suggests one-tap budget moves; at month end the export goes to the accountant, who becomes a second user.

**First 10 customers:** 15 founder interviews in the first two weeks, then 10 design-partner teams free for 3 months on mainnet, with a weekly check-in.

**What we'll measure:** the share of payments approved with no founder action (time given back), founder minutes saved per week, and budgets created per team. **Honest status:** no customer interviews yet; this is the first milestone.

**Pitch deck:** [`docs/deck/Pocket-pitch-deck.pdf`](docs/deck/Pocket-pitch-deck.pdf) (10 slides).

## Business model

- **$8 per human seat per month.**
- **$49 per month per company for the AI controller.**
- **0.5% on payments to sellers** (routing and swap fees on top, passed at cost).

A 15-person team on Pocket: $120 seats + $49 AI + 0.5% of about $20,000 monthly spend ($100), so about **$270 per month**, cheaper than one hour a week of a finance assistant.

## How it uses Fiber (technical breakdown)

```
 Founder's treasury node ──channel── Ada's node      (Ada's budget = her side of this channel)
           │            ──channel── Kofi's node     (Kofi's budget)
           └────────────channel──── Seller node     (sellers are paid from the treasury)
```

| Step | Fiber feature | RPC |
|---|---|---|
| Give a budget | Keysend payment treasury → teammate | `send_payment { keysend }` |
| Teammate pays | Hold invoice from the treasury (hash only, preimage kept by Pocket) | `new_invoice { payment_hash }`, `send_payment { invoice }` |
| Money is locked | Invoice status `Received` (TLC held, not settled) | `get_invoice` |
| AI or founder approves | Treasury reveals the preimage, then pays the seller | `settle_invoice`, `send_payment` |
| Founder declines | Hold cancelled, TLC fails back, budget restored | `cancel_invoice` |
| Overspend attempt | Route building fails: "Insufficient balance: max outbound liquidity …" | `send_payment` error |
| Take back / move budget | Keysend teammate → treasury → other teammate | `send_payment { keysend }` |

- **Public network:** the treasury has a public channel to `bottle.fiber.channel`, one of the official testnet nodes, so it can route to any reachable Fiber node. Pasted invoices are decoded with `parse_invoice` (amount, description, payee, expiry checked) and go through the same hold and approval flow.
- **Stack:** four `fnn` v0.10.1 nodes on CKB testnet (treasury, two teammates, one seller), each with its own key. One small Node.js server (no dependencies) talks to them over JSON-RPC and serves the app.
- **AI controller, two layers** (`decide` in `server.mjs`):
  1. **Rules** (code): AI approval limit, each team's categories, first payment to a new seller, night-time, repeated payments to one seller. If any rule fires, the payment is held for the founder. The AI cannot override this.
  2. **AI review** (Google Gemini): when every rule passes, the AI still reviews the payment like a finance manager. It checks whether the note matches the seller and the person's job, whether it looks personal, whether it is far above what this person usually pays this seller, and whether one purchase is being split. If something is off it holds the payment and says why ("Weekend dinner with friends for 1400 CKB is personal, not business travel"). The AI can only make Pocket stricter, never looser.
  The app labels every hold as **Rule** or **AI noticed**, so the founder always sees which layer stopped it.
- **Channels:** opened on testnet with 19,900 to 29,900 CKB capacity. Payments settle in about one to three seconds.

## Who holds what (security and custody)

```
                 holds                        can do
Treasury node    company key, all preimages   settle (approve) or cancel (decline) holds; send budgets
Teammate node    teammate key                 start a payment, up to its own channel balance
Seller node      seller key                   issue invoices, receive payments
Pocket server    RPC access to the nodes      runs the rules + AI, keeps preimages until a decision
```

- **Where the cap is enforced:** in the teammate's own Fiber node. A payment needs a route, and the only route out of a teammate's node is their channel to the treasury, so the node cannot send more than its side of that channel. When Ada tried to send 6,000 CKB with 4,600 in her channel, `fnn` itself answered "Insufficient balance: max outbound liquidity 460000000000 is insufficient, required amount: 600000000000".
- **Why nothing reaches a seller without approval:** teammates pay the treasury's *hold* invoice, not the seller. The treasury only gets the money when Pocket reveals the preimage, and only then does it pay the seller.
- **Honest limit of this demo:** the teammate nodes run on Pocket's server, so today the server could start payments for them. In production each teammate runs their node on their phone with `@nervosnetwork/fiber-js`, so only they can start a payment, and the treasury keeps only the approve/decline power.

## What is real and what is simulated

| Real | Simulated |
|---|---|
| **Pay any Fiber invoice:** a teammate pastes an invoice from any node on the public testnet and Pocket pays it through the public network after approval. Tested: treasury → `bottle.fiber.channel` (public node) → a seller node on a different machine, invoice status `Paid`, fee 0.04 CKB | |
| Four Fiber testnet nodes, real channels funded on CKB testnet | The listed sellers (Figma, Uber, Google Ads…) are one test Fiber node standing in for real merchants. Pasted invoices are paid to whoever issued them |
| Every budget, hold, approval, decline, top-up, take-back and move is a real Fiber payment | Teammate wallets run on our server. In production each teammate's node would run on their phone (fiber-js) |
| The overspend refusal comes from the Fiber node itself | Amounts are test CKB. Fiber stablecoins (RUSD) are on the roadmap |
| AI reviews and summaries are live model calls | One company ("Northwind Studio") with two teammates |
| Every payment in the Activity feed shows its real Fiber payment hash | The AI review uses each teammate's payment history inside Pocket only |

## Run it yourself

Requirements: Node.js 18+, the official `fnn` v0.10.1 release, testnet CKB from https://faucet-new.nervos.org.

```bash
# 1. start four nodes (company, ada, kofi, vendor), each from the testnet config,
#    with RPC on 8227/8237/8247/8257 and P2P on 8228/8238/8248/8258
# 2. fund the company node from the faucet, connect peers, open channels:
#    company → ada, company → kofi, company → vendor
# 3. run Pocket
GEMINI_API_KEY=... node server.mjs      # http://127.0.0.1:3500
```

Environment variables: `GEMINI_API_KEY` (optional; without it Pocket uses rules only), `RPC_COMPANY`, `RPC_ADA`, `RPC_KOFI`, `RPC_SHOP`, `PORT`, `HOST`.

## Roadmap and go-to-market

1. **Now (hackathon):** budgets, hold-then-approve, AI controller, moves and reclaims on Fiber testnet.
2. **Next 3 months:** teammate wallets on phones with fiber-js. Stablecoin budgets (RUSD on Fiber). Receipts and export to Xero and QuickBooks.
3. **Pay anyone:** route payments to Lightning merchants through Fiber's Cross-Chain Hub, so budgets work wherever Lightning is accepted.
4. **Agents as teammates:** give AI agents a Pocket budget with the same controller and hard caps.
5. **Go-to-market:** launch with Nervos ecosystem teams and DAOs, then Web3 agencies; partner with on-ramps so teams fund Pocket from a bank; mainnet with a small paid pilot group.

## Team

Built by **imprint-hash**.

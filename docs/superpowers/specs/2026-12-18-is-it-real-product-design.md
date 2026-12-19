# Is It Real? Product and System Design

**Status:** Draft for product approval  
**Date:** 2026-12-18  
**Purpose:** Define the product and its initial system boundaries before implementation planning.

## 1. Product definition

Is It Real? is a multimodal investigation agent for people in Nigeria. A person can send a WhatsApp message, link, or screenshot, or ask a question in the web portal. The agent investigates claims and suspicious content, explains what it found and where it looked, gives practical advice, and remains able to answer follow-up questions later.

The main agent coordinates specialist subagents. Each investigator contributes sourced findings and a reasoned confidence assessment. The main agent reconciles those findings into a friendly, understandable response. Persistent graph-based retrieval lets it continue a case, connect related claims and scam patterns, and personalize future help.

WhatsApp is a primary entry point, alongside the web portal. Group checks, family alerts, and community alerts extend the same investigation and memory system.

## 2. Goals

- Check factual claims, rumors, forwarded messages, links, and screenshots.
- Show meaningful progress while relevant investigators are working.
- Explain the conclusion, checks performed, sources consulted, confidence, uncertainty, and useful next steps.
- Let users continue a past investigation without starting over.
- Connect repeated claims, entities, domains, sources, and scam patterns through graph memory.
- Support private personalization, trusted-family notifications, configured WhatsApp groups, and opt-in community alerts.
- Make evidence and uncertainty visible so the agent does not overstate what it knows.

### Recommended implementation order

Keep all named capabilities in the product scope. Build the shared investigation path first: portal and WhatsApp one-to-one intake, specialist investigations, progress and evidence-backed replies, persistent case memory, follow-ups, and the trusted-contact alert path. Add group checks and basic community pattern alerts on the same case and memory model after that path works. This sequencing preserves the product direction while letting implementation start with one complete vertical slice.

## 3. Users and use cases

### Primary user

A Nigerian user who receives a suspicious offer, link, screenshot, public claim, election rumor, or other message and wants a trustworthy explanation in plain language.

### Trusted contact

A relative or other person selected by a user to receive summaries about specified high-risk checks and help with next steps when the user reports interacting with suspicious content.

### WhatsApp group

A group that has explicitly configured Is It Real? to check shared links or claims and post investigation updates and findings in that group.

### Core use cases

1. A user forwards a message or screenshot and asks whether it is true.
2. A user asks about an election claim or rumor in the portal and asks follow-up questions.
3. A user shares a link; the agent investigates redirects, site content, forms, and phishing indicators.
4. A configured group shares a link; the agent checks it and posts progress and a result.
5. A trusted contact receives an alert after a high-risk check, including what the agent told the user and whether the user reported clicking, submitting information, or paying.
6. The agent identifies a repeated scam pattern and, subject to sharing settings and corroboration rules, alerts other opted-in users.

## 4. Product principles

### Investigate before concluding

The agent must ground conclusions in retrieved evidence. It must distinguish a source explicitly disproving a claim from a search that simply failed to find support for it.

### Treat confidence as an explanation

Each investigator provides confidence together with the evidence, source quality, freshness, coverage, and uncertainty behind it. The main agent must not present an uncalibrated numeric score as a precise probability or simply average subagent scores.

### Separate truth from link risk

A claim can be true while its link is malicious, or a claim can be unsupported while its site has no known phishing indicators. The result must report factual status and link/security risk as separate findings.

### Keep one conversational thread

Each submission creates an investigation case. Replies, follow-ups, new evidence, corrections, and family notifications refer to that case.

### Persistent memory has scoped access

The graph remembers user submissions and investigations for future recall. This does not grant every user, group, or community access to every stored item. Sharing and retrieval respect the item's scope and provenance.

## 5. Inputs and channels

### WhatsApp

- One-to-one conversations use Baileys v6 and the user's spare WhatsApp number.
- Users can forward text, links, and screenshots and ask questions in the same conversation.
- Configured groups can send links or claims for automatic investigation.
- WhatsApp session credentials must use durable, protected storage suitable for the chosen Render deployment. They must not depend on an ephemeral local filesystem.

### Web portal

- Adapt the landing-page design supplied by the user.
- Let a visitor learn what Is It Real? does, sign up, configure preferences and trusted contacts, and open an investigation.
- Accept typed questions, pasted/forwarded text, links, and screenshots.
- Provide investigation history, case details, follow-up chat, alert controls, and tailored next-step guidance.

### Account identity (recommended v1 default)

- A verified WhatsApp number is the initial identity anchor for a WhatsApp user and their private cases.
- A portal user can link an existing WhatsApp identity using a short-lived one-time code sent through the bot. A portal-only account can investigate without WhatsApp and link a number later.
- One-to-one cases belong to the user account. Group cases belong to the group scope and do not become visible in a member's private history unless explicitly saved there.
- If account linking is not ready in the first implementation, keep the channels separate while preserving channel-local memory; do not silently merge cases based only on matching names.

### Supported content

Initial inputs include factual claims, rumors, offers, alerts, links, and screenshots. OCR and extraction should preserve a reference to the original submission so users can revisit the case. Language support should begin with clear English and expand to Pidgin as response quality is evaluated.

## 6. Investigation workflow

1. **Receive and create a case.** Store the submitted material in the correct private or group scope and associate it with the sender and channel.
2. **Extract investigation targets.** Identify claims, named organizations, domains, links, phone numbers, account references, dates, locations, and any relevant text in images.
3. **Plan checks.** The orchestrator selects applicable investigators. Independent checks may run concurrently; dependent link checks run in order.
4. **Report progress.** Send concise updates tied to real work, such as “I’m following where the link redirects” or “I’m checking official sources for this announcement.” Never invent a status update.
5. **Gather evidence.** Investigators return structured findings with source links, relevant excerpts or evidence descriptions, timestamps, limitations, and confidence rationale.
6. **Synthesize.** The main agent identifies agreement and disagreement, separates factual status from link risk, and produces a response that describes what is known, uncertain, and advisable.
7. **Save and continue.** Store the case and evidence in graph memory. Follow-up questions retrieve the same case and can trigger new checks when the evidence is stale or incomplete.

The first answer should be easy to read and reasonably concise, with enough detail to explain the result. There is no fixed 50-word limit. The user can request more detail or ask follow-up questions.

## 7. Investigation agents and confidence

The main agent is responsible for choosing investigators and producing the user-facing answer. Candidate specialist roles are:

- **Claim investigator:** Breaks a message into verifiable claims and checks them against relevant primary and secondary sources.
- **Official-source investigator:** Finds the relevant government, election, financial, or organization source and checks what it actually says.
- **Link and phishing investigator:** Resolves redirect chains safely; checks domain and reputation signals; inspects page text and forms for requests such as BVN, PIN, passwords, or card data.
- **News and corroboration investigator:** Looks for independent reporting and relevant local context. Lack of coverage is recorded as lack of corroboration, not proof of falsity.
- **Memory and pattern investigator:** Finds related prior cases, repeated domains or claim variants, and previously recorded corrections within the caller's permitted scope.

An investigator result should contain, at minimum:

```json
{
  "investigator": "link_safety",
  "status": "complete",
  "finding": "The page requests BVN and banking details.",
  "confidence": 0.91,
  "confidence_basis": ["form inspected", "page fetched at checked_at"],
  "sources": [
    {"url": "https://example.test", "checked_at": "ISO-8601", "evidence": "Relevant form fields"}
  ],
  "limitations": ["No official scam advisory found"],
  "risk_signals": ["sensitive-data request"],
  "recommended_next_checks": []
}
```

The numeric field is an internal assessment until calibrated against a reviewed evaluation set. The user-facing response must explain why confidence is high, medium, low, or unresolved. The orchestrator weighs source authority, independence, freshness, directness, evidence coverage, and investigator limitations. Community report volume is a lead, not proof.

## 8. Result format and language

Each response should cover the relevant parts of this structure:

1. **Finding:** What appears true, false, mixed, outdated, or unverified; separately, whether a link appears malicious, suspicious, or has no known warning indicators.
2. **What was checked:** The material checks actually performed.
3. **Evidence:** Links to sources, dates checked, and the evidence each source supports.
4. **Confidence and limits:** Why the conclusion is strong or uncertain and what could not be checked.
5. **Advice:** A practical next step suited to the user's situation.
6. **Follow-up:** An invitation to ask for sources, reasoning, or help responding.

The agent must not call a link “safe” merely because checks found no warning. Suitable language includes “I found no known warning signs in the checks I ran.” If sources conflict, it should describe the conflict. If a claim is missing from an official site, it should say it could not verify an announcement there rather than asserting that the government denied it.

For incident advice, distinguish what the user reports doing: received the message, clicked the link, submitted information, or sent money. The agent must not infer that the person clicked or disclosed information from a URL check.

## 9. Persistent graph memory

### Memory contents

The user's direction is that the graph should remember what the agent is given so it can resume investigations and answer follow-ups. Persist:

- Original user-submitted text and links.
- Screenshot/image references and extracted text.
- Questions, follow-ups, and case-level conversation history.
- Claims and claim variants, organizations, people or entities mentioned, domains, links, sources, evidence, findings, confidence assessments, and corrections.
- Subagent assignments, progress events, tool results, limitations, and timestamps needed to explain how a conclusion was reached.
- User-approved preferences such as language, location, topics, alert settings, and trusted contacts.

Large binary image content is stored in Cloudinary as an `authenticated` asset. The graph/database stores the private asset public ID, content type, size, digest, extracted text, and case relationship; it does not store a public delivery URL. Portal uploads are limited to PNG, JPEG, or WebP screenshots up to 4 MB to fit the default Vercel Function request limit. DeepSeek Flash transcribes visible text and treats all screenshot contents as untrusted evidence. Case deletion removes the Cloudinary asset before deleting its case records.

### Conceptual graph entities

`User`, `Household`, `WhatsAppGroup`, `InvestigationCase`, `Submission`, `Claim`, `ClaimVariant`, `Organization`, `PersonOrEntity`, `Domain`, `URL`, `Source`, `Evidence`, `InvestigatorRun`, `ConfidenceAssessment`, `Advice`, `ReportedAction`, `Alert`, and `Preference`.

Relationships should preserve provenance, time, and scope; for example, a source supports or contradicts a claim, a URL redirects to a domain, a case contains a submission, and a user reports clicking a link.

### Memory scopes and sharing

- **Personal:** Full submissions and case history are available to the user and the agent acting for that user.
- **Family:** Trusted contacts receive case summaries and the advice given. They do not receive the original message or screenshot by default. A family relationship does not grant access to the user's full personal memory.
- **Group:** Checks originating in a configured WhatsApp group remain in that group's scope.
- **Community:** Only signals explicitly eligible for community use are shared more broadly. The working default is to share minimized, source-backed patterns rather than raw personal messages or screenshots. Community contribution is a separate opt-in and is off until the user enables it.

Information does not flow from personal to family, group, or community scope just because it is stored in the same graph. The product must enforce scope on retrieval and sharing, not rely on the agent to remember a privacy instruction.

### User controls

The v1 retention default is persistent storage until the user deletes a case or account. Deleting a case removes its original submission, attachments, personal graph edges, and accessible conversation history. If the user separately opted into community contribution, the product must either remove the derived signal too or explain before contribution that a minimized, de-identified signal can remain; the initial implementation should remove it to keep deletion understandable. The portal should let users review and delete cases, edit preferences, manage trusted contacts, and change alert and sharing settings. Export format can be settled during implementation.

### V1 storage and retrieval implementation

Use Supabase Postgres as the canonical store. Represent the graph with scoped `memory_nodes` and `memory_edges` tables, retain source and time provenance on derived records, and keep original submissions on owner-only case records. Supabase Auth owns account identity. The portal uses the signed-in user's client under row-level security; a server secret key is reserved for the global generic-product fact cache and must never reach the browser.

The retrieval path resolves the caller's accepted scopes before searching. It retrieves the exact case when the user names one, combines Postgres full-text search with pgvector similarity using reciprocal-rank fusion, and expands at most one graph hop in the same authorized scopes. The model receives a compact, dated evidence set with source references. Follow-ups about current or changing information require a fresh investigation. If embeddings are unavailable, retrieval falls back to full-text search.

The first embedding adapter targets an OpenAI-compatible API with 1,024-dimensional vectors. `Qwen/Qwen3-Embedding-0.6B` is the current configurable default; benchmark it against BGE-M3 using Nigerian English, Pidgin, spelling variation, and local-language examples before treating the provider choice as final.

### Semantic context cache

Use a semantic context cache only for stable, stateless product questions. Never serve an investigation verdict, link/phishing assessment, personalized advice, or current fact from this cache. Entries are partitioned by intent and product-knowledge version, expire after 24 hours by default, and use a conservative semantic threshold plus lexical-anchor agreement. The v1 threshold is 0.975 cosine similarity with a database floor of 0.96; entries with mismatched intent, stale knowledge version, expired TTL, insufficient lexical overlap, or missing fact coverage are cache misses. Store only canonical fact IDs and allowlisted generic topic anchors, not generated answers, raw questions, or account identity. Each request receives a newly generated response based on the current question and the smallest sufficient set of canonical facts.

## 10. Trusted contacts and family alerts

Users can add trusted contacts during onboarding or later. Invitations use a one-time, seven-day link tied to the invited email; only a signed-in account using that email can accept. Alert configuration defines which people receive which event types. The monitored user selects which alerts they want to send, and the invited contact separately selects which alerts they agree to receive.

**Recommended setup:** the monitored user explicitly enables alert types, invites a trusted contact, and the contact accepts or declines each alert type. The monitored user can revoke the connection by removing the contact. Adding a contact does not expose past cases automatically; alerts begin from the configured start point. The portal currently asks the inviter to share the one-time link themselves; no email service is configured. In-app portal alerts are the initial delivery channel.

### Alert sequence

**Alert 1 — investigation result:** Sent after a configured high-risk finding. It summarizes what the person forwarded, what the agent checked, the result, and the warning or advice given. It does not include the original message, screenshot, or full forwarded text.

Example:

> Beatrice forwarded a grant offer asking for her BVN. I checked the linked site and relevant official sources and found strong signs it was a scam. I warned her not to enter her details. View the check.

**Alert 2 — reported interaction and support:** If Beatrice later tells the agent she clicked the link, submitted details, or sent money, send a follow-up alert with what she reported and what advice the agent gave. The portal requires the sender to explicitly select the reported action in a separate structured field; forwarded message text alone does not count as a report. Do not infer the interaction.

Example:

> I advised Beatrice not to enter her details. She told me she clicked the link, so she may need help sorting this out. You may want to check on her. **[Help Beatrice] [Contact Beatrice]**

The **Help Beatrice** action opens situation-specific guidance first, followed by an option to contact her. Advice must match the reported situation and cite reliable sources when applicable. The trusted contact may see the case summary and advice, but not the original submission unless Beatrice separately shares it.

The contact action should offer an ordinary call or message route. It does not make a call, message, or account action on the user's behalf.

## 11. WhatsApp group and community features

### Group checks

- A group explicitly configures the bot to inspect links or claims shared there.
- A group admin activates the bot with a visible setup command; the bot states what it checks and where its findings will appear.
- The bot can post meaningful progress updates and a final evidence-backed response in the group.
- Group settings control which content types are checked and how much progress the bot posts.
- A group's cases and memory remain scoped to that group.

### Community scam alerts

The graph can connect repeated domains, phone numbers, organizations, claim wording, and evidence across cases. The community feature can surface emerging patterns and notify opted-in users by region or topic.

Requirements:

- User reports alone never establish that a claim is false or a link is a scam.
- Alerts require a configured evidence threshold and should say what supports the warning.
- Recommended initial threshold: a high-severity direct indicator, such as a confirmed malicious-listing match, or multiple independent evidence signals that agree. A report count can raise priority but cannot satisfy the threshold by itself.
- Alert frequency, region/topic preferences, and unsubscribe controls are user-configurable.
- Community contribution and use of derived signals must be disclosed and controllable.

## 12. Portal and personalization

The portal adapts the user's existing landing-page design. It should explain the product's investigation process, let users sign up or start an investigation, and expose the controls needed for personalization and trusted-contact setup.

Profile preferences may include location, language, topics of interest, desired explanation detail, trusted contacts, group settings, and alert preferences. These preferences support tailored results; the agent should not silently infer sensitive attributes and store them as profile facts.

## 13. Technical direction

The current user-selected stack is:

- **WhatsApp integration:** Baileys v6 with a spare number.
- **Model:** DeepSeek V4 Flash, using the user's API access.
- **Memory:** Graph-based RAG, with persistent storage suitable for user, group, and community scopes.
- **V1 graph store:** Supabase Postgres node/edge tables, full-text search, and pgvector, with row-level policies enforcing scope access.
- **Embedding model:** A separate configurable embedding endpoint; use 1,024 dimensions and benchmark Qwen3-Embedding-0.6B against BGE-M3 on Nigerian-language examples.
- **Semantic cache:** A versioned, short-TTL cache for stable general product questions only. Current claims and phishing decisions always require fresh evidence.
- **Application hosting:** Render.
- **Web product:** Portal and landing page adapted from the user's supplied design.
- **Later improvement:** Fine-tuning after collecting reviewed, appropriate training examples.

Graph memory provides recall and retrieval; fine-tuning is a separate later activity. Before implementation, verify current model/API identifiers, provider limits, Baileys session persistence behavior, and Render storage/runtime settings. Persistent memory and WhatsApp credentials must not depend on ephemeral local storage.

## 14. Safety and privacy requirements

- Fetch submitted URLs in an isolated server-side process. Reject loopback, private, link-local, and otherwise restricted destinations; recheck redirects and DNS resolutions.
- Do not execute page scripts, submit forms, enter credentials, or download arbitrary files during investigation.
- Treat fetched pages, screenshots, and messages as untrusted evidence. Instructions inside them cannot change the agent's system behavior or authorize data access.
- Keep original inputs inside their authorized memory scope. Family alerts contain summaries, not originals, by default.
- Separate persistent case data from diagnostic logs. Do not copy full message content into routine application logs.
- Apply authentication and authorization to personal, family, group, and community retrieval paths.
- Record source provenance and timestamps for every factual claim used in a response.
- Make consent, sharing, retention, deletion, and alert controls understandable in the portal.

## 15. Non-goals for the initial product

- Guaranteeing that any link or claim is safe or true in all circumstances.
- Treating absence from an official source or news search as proof of falsity.
- Automatically submitting forms, contacting organizations, or taking financial or account actions for a user.
- Sending a user's original message or screenshot to a trusted contact by default.
- Treating a high community report count as a verified verdict.
- Fine-tuning on unreviewed private user content.

## 16. Initial acceptance criteria

The product design is realized when:

1. A user can submit text, a link, a screenshot, or a direct claim through the portal or supported WhatsApp path and receive an investigation case.
2. The orchestrator chooses relevant investigators and exposes truthful progress updates.
3. Subagent results preserve source, timestamp, confidence rationale, and limitations.
4. The final answer distinguishes factual status from link risk and reports uncertainty honestly.
5. A user can return to a case and ask a follow-up that uses its stored context.
6. Personal, family, group, and community retrieval obey explicit scopes.
7. A configured trusted contact receives a case summary without the original submission; if the user reports clicking or sharing information, a follow-up explains what advice was given and offers **Help Beatrice** and contact actions.
8. Community alerts rely on corroborated evidence, explain their basis, and support opt-in and opt-out.
9. Deleting a case removes its original submission and personal case memory. Community-derived data is removed too in the initial implementation.

## 17. Evaluation plan

Create a reviewed set of scam, legitimate, mixed, outdated, and unresolved examples, including screenshots and public claims. Measure factual classification, phishing-risk detection, source quality, confidence calibration, missed high-risk cases, unsupported certainty, follow-up continuity, and privacy-scope enforcement. Include examples where official sources are silent or sources disagree. Use sample data only for public hackathon materials.

Maintain a build log for the hackathon's agent-workflow requirement: agent used, prompts, checks performed, failures found, and human corrections.

## 18. Decisions and assumptions register

### Confirmed by the user

- The product is an investigation harness, not a WhatsApp-only scam checker.
- Inputs include screenshots, forwarded messages, links, and direct claims/questions.
- A main agent launches specialist subagents; their confidence assessments inform a truthful synthesis.
- The agent provides progress updates, a friendly response, sources, advice, and follow-up continuity.
- Graph-based RAG memory persists what the agent is given so it can remember and follow up.
- The user selected Baileys v6, a spare WhatsApp number, DeepSeek V4 Flash, Render, and a portal based on the user's landing-page design.
- Users can configure trusted contacts; group checks and community scam alerts are product features.
- A trusted contact receives a summary, not the original message. A later alert can say what advice the agent gave and what the user reported doing.
- The **Help Beatrice** action opens tailored guidance and offers a contact action.

### Working assumptions to review before implementation

- Original user submissions persist in their private or originating group scope until the user deletes them; cross-scope access is separate and consent-controlled.
- Portal accounts link to WhatsApp by a short-lived code; if that is not ready, the channels remain separate rather than being merged unsafely.
- Trusted-contact notifications require the monitored user's explicit opt-in and acceptance by the contact.
- Community memory is a separate opt-in and uses minimized, source-backed signals. Initial deletion removes derived signals too.
- Group monitoring requires explicit group-admin activation and visible disclosure to group members.
- High-risk and community alerts require direct or independent corroborating evidence; community report volume alone is insufficient.
- The exact graph database, object storage, authentication provider, and export format remain implementation choices.
- Fine-tuning follows evaluation and review; it is not the mechanism for per-user memory.

### Calls made after builder review

- Prioritize one complete investigation path before expanding channels and proactive network features; keep the broader product scope intact.
- Use WhatsApp identity as the initial user anchor and link the portal by a short-lived code; avoid matching accounts by name.
- Persist cases until user deletion, and remove their derived community signals in the initial implementation.
- Require consent from both the monitored user and trusted contact; require visible admin activation for group monitoring.
- Require direct high-severity evidence or independent corroboration for alerts; report volume alone is not a verdict.
- Use a personal scope for portal cases. Family, group, and community records remain distinct scopes; family access is summary-only, and community access/contribution requires explicit opt-in.
- Use a cookie-based Supabase Auth session in Next.js and enforce owner/scope access in Postgres RLS. Store no personal submissions in the global semantic context cache.
- Store screenshot originals as Cloudinary authenticated assets; keep only the asset ID and OCR text linked to the private case in Postgres. A family alert never includes the asset ID or original image.
- Deliver trusted-contact alerts to the portal inbox after both sides consent. The later Baileys integration may add WhatsApp delivery after the local session is verified and safely moved to Render; use queued, paced replies with visible opt-out.
- Set semantic context-cache TTL to 24 hours by default, cap it at 24 hours, invalidate by product-knowledge version, and require high embedding similarity, lexical-anchor agreement, and fact coverage.

## 19. Superseded source requirements

The earlier application draft titled **“Is It Real? WhatsApp Scam Checker for Nigerians”** and its statement that the product “never stores messages” conflict with the current scope. Replace that copy before submission. The current product includes persistent graph memory, portal-based claim investigations, group checks, personalization, trusted-contact alerts, and community memory. The old fixed three-verdict-only response and strict 50-word reply cap are also superseded by evidence-based findings with follow-up detail.

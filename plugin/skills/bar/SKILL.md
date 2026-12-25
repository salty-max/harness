---
name: bar
description: Hold a feature or a whole project to the quality bar in accessibility, security, privacy and the law, in a project whose harness.toml says version = 2. Use before building anything there that touches personal data, payments, sign-in or public pages, before a first release, and when the owner asks for an audit.
---

# The bar

It is part of done, not polish. Take the parts that apply, and say which do not
and why. `/harness:bar` alone audits the project; before a feature, answer
"Before building" and stop for the owner when a question is theirs.

Never invent the owner's legal identity, an address or a contact: ask. This is
not legal advice: name the rule, and say when a lawyer should read it.

## Before building

- **Personal data?** Name each field, why it is needed, how long it stays, who
  else receives it, in which country. What has no reason is not collected.
- **Payment, minors, health, or an automated decision about a person?** Stop:
  the owner decides with the rule in front of them.
- **A new outside service?** What it is sent, its data agreement, and what
  happens when it is down.

## Accessibility: WCAG 2.2 AA

- Go through it by keyboard alone: every action reached, focus always visible
  and never hidden behind something, no trap.
- Read the accessibility tree: names, roles, states, headings in order,
  errors tied to their field, changes announced.
- Measure contrast in every theme: 4.5:1 for text, 3:1 for large text,
  controls and focus. A number, never a look.
- Targets of 24 by 24 CSS pixels, zoom to 400%, no meaning by colour alone, the
  page's language declared.
- Beyond AA, and held to all the same: Escape closes what opened, reduced
  motion is respected.
- An automated tool (axe) finds a part of it. Its silence is no proof.

## Security

- No secret in the repository or its history, none in the client's bundle.
- Every entry validated on the server. Every read and write checked against
  who is asking: try another user's id.
- Headers: a content security policy without `unsafe-inline` for scripts,
  HSTS, `nosniff`, a referrer policy, framing refused.
- Cookies `HttpOnly`, `Secure`, `SameSite`. Limits on sign-in, sending and
  anything that costs money.
- Dependencies current, the audit read, actions pinned, tokens with the least
  they need.

## Privacy and the law

- **GDPR**: a privacy page that says what is true today, a way to get and to
  delete one's data that works.
- **Cookies and storage** (ePrivacy, in France article 82 of the Informatique
  et Libertés act): nothing on the device beyond what the service needs without
  consent, and refusing as easy as accepting.
- **Public and French**: a legal notice (who publishes, who hosts). Selling to
  consumers adds terms, prices with tax and the right to withdraw.
- **European Accessibility Act**: whether the service is covered (e-commerce
  is, a service by a microenterprise is exempt: check its size), and the
  accessibility information it then owes.
- Licences of what is shipped: code, fonts, pictures, data.

Rules change: check the text in force before relying on this list.

## The answer

A table: what, where (file or page), how it was measured, how bad, the fix.
What fails first. Then what was not checked, and how it could be. In an audit
fix nothing before the owner has seen it.

# Password Vault: "safe deposit" identity

**Intent:** The vault looked like Task Reminder and Expense Tracker. It should feel like its own product. Approved by the owner on 2026-12-22.

**Approaches:** as for Task Reminder: identity through tokens, type and signature pieces, layouts kept (picked).

**Design**
- Cold steel and deep blue. Dark (default): `#0b111d` base, `#121a2b` cards, `#1a2438` raised, steel text `#e6ebf5`, vault blue `#6f9bff`. Light: pale steel `#edf1f6`, white cards, ink `#0f1726`, blue `#2b56d6`.
- Type: Space Grotesk for text; passwords and codes in JetBrains Mono.
- Signature: a lock in the header whose shackle visibly opens on unlock and closes on lock; each login card gets a site tile coloured from its name; the list opens with a search field (title, username, website) above the cards.
- Cards read like deposit boxes: a hairline steel frame, the masked password on a recessed strip.

**Non-goals:** no change to encryption, MFA, API or behaviour. **Anti-goals:** glowing "cyber" effects; looping motion.

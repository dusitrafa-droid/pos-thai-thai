# THAI THAI POS – notes for Claude

The owner writes in Thai; reply in Thai. Prices are CHF.

## After every update
End every message that reports a change with the links to both control screens, so the owner can tap straight in:

- แอปหลัก (POS): https://claude.ai/artifact/YNhF5SzBvRCsEYb8Uyy46r
- หน้าครัว (iPad): https://dusitrafa-droid.github.io/pos-thai-thai/kitchen/

Add the guest pages the change touched, e.g. Walk-in `order/?t=0`, from home `order/?t=h`, tables `order/?t=1`…`5`
(base https://dusitrafa-droid.github.io/pos-thai-thai/).

## Layout
- `index.html` – the POS artifact (menu DEF, CATS). Its live menu is in the artifact db at `config/menu`.
- `order/`, `kitchen/`, `shared/` – the QR ordering site on GitHub Pages, backed by Firebase (project thai-thai-zunzgen).
- `shared/menu.json` – guest menu, exported from the POS menu; regenerate it whenever the POS menu changes.
- `shared/pay.js` – TWINT QR / link for ordering from home (empty until the business account exists).
- `firebase/firestore.rules` – rules template; the owner pastes it into the Firebase console (replace STAFF_UID).
- `qr/` – printable QR cards.

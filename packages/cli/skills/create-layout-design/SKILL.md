---
name: create-layout-design
description: Creates or updates design.yaml and tokens.json for the layout oracle from an app's own code. Use when the user wants to set up the layout checks, check colours or cut-off text, or name design tokens in a layout spec.
---

# Create the design of an app for the layout oracle

`design.yaml` says what the app's design allows. It is optional, and so is each
field. Add a field only when the app's code gives its value.

| Field | Gives | Take it from |
|---|---|---|
| `tokens` | Colours and lengths for specs, text styles for `text-fit` | The theme |
| `fonts` | `text-fit` on iOS and Android, and which texts are large for `contrast` | The font files. Needs a Mac |
| `may-shorten` | Fewer false alarms of `text-fit` | Line limits in the components |
| `ios-app-label` | A gap when an iOS capture shows another app | The display name of the app |

Rules for all steps:

- Take each value from the code, and note the file it came from. Never read a
  value from a screenshot or from a finding, and never guess one.
- Leave out what you can't find, and say so in the report.
- A finding is not a reason to change the design. Never add to `may-shorten`, or
  change a token, to make one go away.

## 1. Look at what is there

1. Find the folder for the layout files: the one with `specs/` or `design.yaml`,
   or else a new `layout/` next to the e2e tests.
2. If it has a `design.yaml`, update it. Keep what is there, and list each value
   that differs from the code instead of replacing it.
3. Find out if the e2e targets are iOS, Android or web.
4. Find the theme. Look for a tokens file, a theme object, a Tailwind config or
   `@theme` block, or CSS custom properties. With two or more themes that all look
   in use, ask the user which one counts. Ask nothing else in this step.

## 2. Export the tokens

Write a small script in the app that imports the theme and writes `tokens.json`.
Give it a `--check` option that fails when the file is behind, so CI can run it.
Don't copy values by hand, as they fall behind. When the theme can't be imported,
such as CSS, let the script parse the file.

`tokens.json` is in the W3C Design Tokens format, with only these groups. Leave
out a group that the theme does not have.

```json
{
  "color": {
    "light": {
      "primary": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [0.1176, 0.3608, 0.9804], "hex": "#1E5CFA" } }
    }
  },
  "space": {
    "sm": { "$type": "dimension", "$value": { "value": 8, "unit": "px" } }
  },
  "size": {
    "touch": { "$type": "dimension", "$value": { "value": 44, "unit": "px" } }
  },
  "text": {
    "body": { "$type": "typography", "$value": { "fontFamily": "system-ui", "fontSize": { "value": 15, "unit": "px" }, "fontWeight": 400, "lineHeight": 1.3333, "letterSpacing": { "value": 0, "unit": "px" } } }
  }
}
```

- `color` has one group for each scheme, such as `light` and `dark`, with the same
  names in each. An app with one scheme has only `light`.
- `hex` has six digits. Leave out a see-through colour.
- `px` stands for points on iOS, dp on Android and CSS px on the web. Turn `rem`
  into px.
- `lineHeight` is a multiple of the font size. Leave out all of `text` when a style
  has no line height in the code: `text-fit` would call its texts cut off.
- `text` is not used on the web, where the browser measures each text. Leave it out
  for an app that only runs there.
- Keep the names of the theme. A name in a spec is then easy to find in the code.

## 3. Write design.yaml

```yaml
# The name of the app on iOS, as under its icon.
ios-app-label: Shop

tokens: tokens.json

# Texts that the design shortens with "…", and the lines they keep.
may-shorten:
  product-card-*-name: 2
```

- `ios-app-label`: `expo.name` in the Expo config, or `CFBundleDisplayName`. Leave it
  out when builds have different names.
- `may-shorten`: find `numberOfLines`, `lineLimit`, `maxLines`, `line-clamp` and
  `text-overflow`. Each needs the test ID of that text, where `*` is any text. A
  limit in the code can be a mistake too, such as one line for a price, so only
  add names and other texts of any length. List the rest for the user.

## 4. Add the fonts, on a Mac

Only for `text-fit` on iOS and Android, and only when `tokens.json` has `text`.
Without a Mac, skip this step and say that `text-fit` is not checked yet, nor a text with a
contrast from 3:1 to 4.5:1.

A table has the width of each character, for each size and weight in `text`. The
script is [`font-widths.swift`](../../../../apps/shop/e2e/layout/scripts/font-widths.swift):

```bash
swift font-widths.swift system 15/400 20/700 > fonts/san-francisco.json
swift font-widths.swift Inter.ttf 15/400 20/700 > fonts/inter.json
```

`system` is the font of iOS. The one of Android is Roboto, and needs its font file.
Then name the table of each `fontFamily`. A phone that you leave out is not
checked.

```yaml
fonts:
  system-ui: { ios: san-francisco, android: roboto }
  Inter: inter
```

## 5. Check it

1. Run `validate`. Compare the counts it prints for the design with the theme.
2. If there is a saved run, run `check` on it with and without the new design.
   Explain each finding that is new or gone. A new `text-fit` finding on many
   texts means a wrong text style or font: correct that at its source.
3. Run the script of step 2 with `--check`.

## 6. Report

Keep it short:

- The files you wrote, and where the values of each field came from
- What you left out, and which check does not run because of it
- The entries of `may-shorten`, for the user to confirm, and the line limits you
  did not add
- Findings that are new. Offer to fix them, and don't change the design for them

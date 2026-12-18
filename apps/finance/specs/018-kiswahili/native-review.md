# Tanzanian Kiswahili review

These are draft translations, not native-reviewed copy. The target is clear,
everyday Tanzanian Kiswahili for people tracking personal finances. Review the
Swahili alongside the same-key English catalog; all four catalogs need a read.

Please answer with a preferred phrase and, if possible, an example in context.

| Question                                                                                                                                                                    | Draft wording                                               | Where it appears                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| What is the most natural term for a named collection of accounts shared with others? Is “Mazingira ya kazi” understandable, or would “Kikundi” or another term work better? | Mazingira ya kazi                                           | `nouns.workspace`, workspace messages                              |
| Is “Matumizi” right for money spent, and “Mapato” for money received (including gifts/refunds), or should expense use “Gharama”?                                            | Matumizi / Mapato                                           | `nouns.expense`, `nouns.income`                                    |
| How would you distinguish an app sign-in account from a bank/cash ledger when both are “Akaunti”?                                                                           | Akaunti                                                     | `nouns.account`, login and account settings                        |
| Would people prefer “Kundi” or “Aina” for transaction categories, and “Lebo” for tags? Categories and tags are separate features.                                           | Kundi / Makundi; Lebo                                       | category/tag nouns and forms                                       |
| How should we say “archive” so people know it hides a record without deleting it?                                                                                           | Weka kwenye kumbukumbu                                      | archive actions and filters                                        |
| Should “passkey” stay in English, or have a Kiswahili explanation? It is distinct from a password and a recovery phrase.                                                    | Passkey; Nenosiri; Kifungu cha urejeshaji                   | bank setup and recovery catalogs                                   |
| Are the bank connection instructions clear about a one-use token, encryption, revocation, and the original passkey? Please check that no security meaning is lost.          | Tokeni ya usanidi; usimbaji fiche; taarifa ya uthibitishaji | all `bank` instructions, especially recovery/unlock/claim failures |
| Is “Sawazisha sasa” a familiar action for bringing in bank transactions?                                                                                                    | Sawazisha sasa                                              | `bank.sync`, bank status/history                                   |
| Is “Salio lililokokotolewa” understandable for a balance calculated from recorded transactions?                                                                             | Salio lililokokotolewa                                      | `labels.calculated_balance`                                        |
| Do date controls and their “Mwanzo / Mwisho” labels read naturally? Would “Kuanzia / Hadi” fit better?                                                                      | Mwanzo: Tarehe; Mwisho: Tarehe                              | shared date label templates                                        |
| Are the crop/perspective/contrast instructions understandable without technical knowledge?                                                                                  | Punguza; marekebisho ya mtazamo; utofauti wa mwangaza       | photo-cropper and image-editor catalogs                            |

## Grammar and complete screens

The app reuses generic templates across nouns with different noun classes. Some
Swahili labels use colon forms (`Jina: Akaunti`, `Jina: Kundi`, `Imehifadhiwa: …`)
to avoid incorrect agreement. Are these natural enough? Please review complete
rendered labels rather than isolated words, especially the Add/Select/All/Next/
Previous templates. If complete noun-specific messages are needed, identify the
exact cases for a follow-up catalog/caller change.

Review singular/plural forms (Muamala/Miamala, Kundi/Makundi, Ukurasa/Kurasa),
capitalization when nouns appear in sentences, and the difference between
transfers between one's own accounts and ordinary electronic payments.

Existing saved category/workspace names remain as entered, including old English
defaults. They are data, so changing language does not translate them. Please
review new workspace defaults separately from existing names.

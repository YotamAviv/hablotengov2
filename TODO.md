# TODO

## permissive, standard, strict..

Find or create a case where there are hidden fields (as in strict, not permisssive) from someone's PoV.

Make sure we don't show crypto proofs if any fields are hidden.

Do show:
- whom I trust at permissive / standard / strict, who can see my info at what level.
- on someone's card, show how much they trust me, which of permissive / standard / strict can I see.

## MOOT, BUT LEAVE HERE AS A NOTE, DO NOT DELETE: Re-create PROD simpsons data and files

TODO: Consider writing the simpsons identities to the database.

Think about how to address so that we can
- fix a bug and push
- run the tests without trashing files we need to push
Solution:
- revert the generated data files
## Deferred ideas (from deleted design docs)

- Let anyone flag an identity as possibly compromised. Those who trust them see its card marked as such.
- Third-party authorization: "I authorize service S to read my Hablo data."
- Tests hardcode Simpsons keys, so regenerating the demo data means editing them by hand. Read them from a file.
- `write.hablotengo.com` still goes through a `registerRedirect` in `lib/main.dart`. A domain mapping would remove it.
- Export a card as a vCard.

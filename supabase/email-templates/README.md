# Sign-in email

Record of the text used in Supabase → Authentication → Emails → "Magic link or
OTP" (project **PT app**). A change here does nothing until it is pasted there.

- Subject: `Kirjautumiskoodisi · Your sign-in code`
- Body: `sign-in-code.html`

**Never add a link (`{{ .ConfirmationURL }}`) back.** The link and the code are
one single-use token. On 27 Dec 2026 something opened the link about 20 seconds
after sending, most likely a company mail filter, and the code was then refused.

Every app that signs in uses this one email: Coach (code since 0.15.1), the
intake page and the four client apps.

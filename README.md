# Password Vault frontend

React 19, Vite 7, TypeScript, CSS modules. Port 5177. All encryption happens in the browser: Argon2id derives the
key from the master password, and AES-256-GCM encrypts passwords, item details and security questions.

- `src/vault/` holds the encryption and the vault API calls.
- `src/context/VaultContext.tsx` locks and unlocks the vault. The key stays in a ref, never in React state.
- `src/auth/` is the shared Eternivity sign-in, with a refresh on 401.

```
npm run dev     # needs eternivity-auth on 8080, the backend on 8082 and the portal on 5175
npm run build
npm run lint
```

Pushes to `main` deploy to the Pi.

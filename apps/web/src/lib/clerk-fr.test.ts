import { enUS, frFR } from '@clerk/localizations'
import { describe, expect, it } from 'vitest'
import { clerkFr } from './clerk-fr'

describe('clerkFr', () => {
  it('fills the strings frFR leaves in English, keeps the rest', () => {
    expect(frFR.formFieldInputPlaceholder__signUpPassword).toBeUndefined()
    expect(enUS.formFieldInputPlaceholder__signUpPassword).toBe('Create a password')
    expect(clerkFr.formFieldInputPlaceholder__signUpPassword).toBe('Créez un mot de passe')
    expect(clerkFr.signUp?.protectCheck?.title).toBe('Vérification de votre demande')
    // Untouched French survives the merge.
    expect(clerkFr.formFieldInputPlaceholder__password).toBe(frFR.formFieldInputPlaceholder__password)
    expect(clerkFr.signIn?.start?.title).toBe(frFR.signIn?.start?.title)
    expect(clerkFr.unstable__errors?.form_password_pwned).toBe(frFR.unstable__errors?.form_password_pwned)
  })
})

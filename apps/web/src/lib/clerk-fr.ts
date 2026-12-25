// Clerk's French (@clerk/localizations frFR) with the strings it doesn't
// translate yet that a reader can meet: Clerk 7's sign-up password
// placeholder ("Create a password" on 2026-12-25), the bot check, a
// compromised password, a few errors. Company features (billing, SSO,
// organizations, directory sync) are left out: the site doesn't use them.
// Missing keys fall back to English, so a new one shows up in English first.

import { frFR } from '@clerk/localizations'

const protectCheck = {
  loading: 'Chargement…',
  referenceLabel: 'Référence',
  restartButton: 'Recommencer',
  retryButton: 'Réessayer',
  subtitle: 'Merci de patienter pendant que nous vérifions votre demande.',
  title: 'Vérification de votre demande',
}

export const clerkFr = {
  ...frFR,
  actionBlocked: {
    ...frFR.actionBlocked,
    subtitle: 'Pour votre sécurité, cette demande n’a pas pu aboutir.',
    title: 'Nous n’avons pas pu traiter cette demande',
    traceIdLabel: 'Référence',
  },
  badge__banned: 'Banni',
  formFieldInputPlaceholder__signUpPassword: 'Créez un mot de passe',
  formFieldInput__emailAddress_format: 'Exemple : nom@exemple.com',
  signIn: {
    ...frFR.signIn,
    emailLink: {
      ...frFR.signIn?.emailLink,
      verifiedTransferable: {
        ...frFR.signIn?.emailLink?.verifiedTransferable,
        subtitle: 'Retournez sur l’onglet d’origine pour continuer',
        title: 'Adresse e-mail vérifiée',
      },
    },
    passkeyMfa: {
      ...frFR.signIn?.passkeyMfa,
      subtitle:
        'Votre clé d’accès confirme que c’est bien vous. Votre appareil peut demander votre empreinte, votre visage ou le code de verrouillage.',
      title: 'Utilisez votre clé d’accès',
    },
    passwordCompromised: { ...frFR.signIn?.passwordCompromised, title: 'Mot de passe compromis' },
    passwordUntrusted: { ...frFR.signIn?.passwordUntrusted, title: 'Mot de passe non fiable' },
    protectCheck: { ...frFR.signIn?.protectCheck, ...protectCheck },
  },
  signUp: {
    ...frFR.signUp,
    protectCheck: { ...frFR.signUp?.protectCheck, ...protectCheck },
  },
  userProfile: {
    ...frFR.userProfile,
    mfaTOTPPage: {
      ...frFR.userProfile?.mfaTOTPPage,
      authenticatorApp: {
        ...frFR.userProfile?.mfaTOTPPage?.authenticatorApp,
        qrCodeLabel: 'QR code pour l’application d’authentification',
      },
    },
  },
  unstable__errors: {
    ...frFR.unstable__errors,
    action_blocked: 'Cette action n’a pas pu aboutir. Réessayez plus tard, ou contactez-nous si le problème persiste.',
    external_account_not_found: 'Compte introuvable. Inscrivez-vous, ou connectez-vous avec un autre compte.',
    form_new_password_matches_current: 'Le nouveau mot de passe doit être différent de l’actuel.',
    form_password_matches_identifier:
      'Le mot de passe ne peut pas être votre adresse e-mail, votre numéro ou votre nom d’utilisateur. Choisissez-en un autre.',
    form_password_untrusted__sign_in:
      'Votre mot de passe a peut-être été compromis. Pour protéger votre compte, connectez-vous autrement : il vous faudra ensuite le réinitialiser.',
    oauth_access_denied: 'Vous n’avez pas autorisé l’accès à votre compte.',
    protect_check_execution_failed: 'La vérification n’a pas abouti. Réessayez.',
    protect_check_invalid_script: 'Impossible de charger la vérification. Contactez-nous si le problème persiste.',
    protect_check_invalid_sdk_url: 'La vérification n’a pas pu démarrer. Contactez-nous.',
    protect_check_required:
      'Cette connexion demande une vérification supplémentaire qui ne peut pas s’afficher ici. Réessayez ou utilisez un autre moyen de connexion.',
    protect_check_script_load_failed:
      'Impossible de charger la vérification (problème de réseau, ou un bloqueur). Réessayez, ou contactez-nous.',
    protect_check_timed_out: 'La vérification a pris trop de temps. Réessayez.',
    protect_check_unsupported_environment:
      'La vérification ne fonctionne pas dans cet environnement. Continuez dans un navigateur classique, ou contactez-nous.',
    signup_rate_limit_exceeded: 'Trop de demandes. Réessayez dans un instant.',
    something_went_wrong: 'Une erreur est survenue. Réessayez.',
    ticket_expired_code: 'Ce lien a expiré. Recommencez ou demandez-en un nouveau.',
    ticket_invalid_code: 'Ce lien n’est plus valide ou a déjà servi. Recommencez ou demandez-en un nouveau.',
    too_many_requests: 'Trop de demandes. Réessayez dans un instant.',
    too_many_unverified_identifications:
      'Trop de vérifications en attente sur ce compte. Retirez une adresse ou un numéro non vérifié dont vous n’avez plus besoin, ou attendez quelques minutes, puis réessayez.',
  },
} satisfies typeof frFR

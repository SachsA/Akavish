import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { ContentPage } from '@/components/ContentPage'
import { ProcessorTable } from '@/components/ProcessorTable'
import { LEGAL_LAST_UPDATED, PUBLISHER } from '@/lib/legal'
import { AnalyticsOptOut } from '@/components/AnalyticsOptOut'

export const metadata: Metadata = {
  title: 'Politique de confidentialité',
  description:
    'Les données collectées par Akavish, qui les traite, et vos droits.',
}

export function ConfidentialitePage() {
  return (
    <ContentPage
      lang="fr"
      title="Politique de confidentialité"
      subtitle={`Dernière mise à jour : ${LEGAL_LAST_UPDATED.fr}`}
    >

      <h2>En résumé</h2>
      <p>
        Lire Akavish ne demande ni compte ni pistage : le site compte ses propres
        visites anonymement, sans cookie ni tiers (vous pouvez refuser, voir plus
        bas). Nous ne vendons ni ne
        partageons vos données à des fins publicitaires, nous ne constituons pas
        de profils de lecteurs et nous n’utilisons aucun cookie publicitaire. Si
        vous créez un compte, nous conservons votre adresse e-mail pour vous
        permettre de vous reconnecter, ainsi que les articles que vous
        enregistrez, les jeux et les équipes, tournois et matchs esport que vous suivez, les notifications qui les concernent, et votre backlog (votre liste de jeux) si vous en tenez un. Si vous vous abonnez à la newsletter, nous
        conservons votre adresse e-mail pour vous l’envoyer, jusqu’à votre
        désinscription. Rien de plus.
      </p>

      <h2>Responsable du traitement</h2>
      <p>
        Akavish est édité par {PUBLISHER.name}, responsable du traitement au sens
        du RGPD. Contact :{' '}
        <a href={`mailto:${PUBLISHER.privacyEmail}`}>{PUBLISHER.privacyEmail}</a>.
        Les informations d’édition et d’hébergement figurent dans les{' '}
        <Link href="/legal">mentions légales</Link>.
      </p>

      <h2>Données collectées</h2>
      <p>
        <strong>Lorsque vous lisez simplement le site.</strong> Notre hébergeur
        enregistre des journaux serveur standards, qui contiennent votre adresse
        IP. Nous mesurons l’audience avec Vercel Web Analytics, sans cookie :
        l’outil compte les pages vues et le pays approximatif, sans vous
        identifier ni vous suivre d’un site à l’autre. En cas d’erreur, un
        rapport est envoyé à Sentry — configuré pour exclure votre adresse IP,
        les cookies, les en-têtes et le contenu des formulaires.
      </p>
      <p id="audience">
        <strong>Notre propre mesure d’audience.</strong> Pour savoir quels
        articles sont lus et comment les lecteurs nous trouvent, le site compte
        ses propres visites, dans notre propre base de données (Neon), sans
        aucun tiers : les pages ouvertes, si un article est lu jusqu’au bout et
        combien de temps, les recherches tapées, les boutons de partage
        utilisés, la page ou le site d’où vous venez, si vous êtes sur mobile ou
        ordinateur, et la langue du site. Pour distinguer un lecteur qui revient
        d’un nouveau, votre navigateur garde un nombre aléatoire dans son
        stockage local (pas un cookie), renouvelé tous les 13 mois. Il n’est
        jamais relié à votre compte, à votre nom ni à votre adresse e-mail, et
        nous ne conservons pas votre adresse IP pour cela. Nous ne regardons que
        des totaux. La mesure est coupée quand votre navigateur envoie Global
        Privacy Control ou Do Not Track, et vous pouvez la couper ici, pour ce
        navigateur :
      </p>
      <AnalyticsOptOut />
      <p>
        <strong>Si vous créez un compte.</strong> L’inscription et la connexion
        sont gérées par Clerk, qui conserve votre adresse e-mail ainsi que le nom
        et l’avatar que vous choisissez de fournir. Si vous vous connectez avec
        Google, Discord, Twitch ou X, ce service transmet à Clerk votre adresse
        e-mail, votre nom et votre avatar, selon sa propre politique de
        confidentialité ; nous ne voyons jamais votre mot de passe chez lui.
        Notre propre base de données (Neon) conserve une copie du nom, de
        l’adresse e-mail et de l’avatar de votre compte tels que Clerk les
        connaît, votre rôle sur le site (le badge affiché à côté de votre nom,
        par exemple « Author »), les articles que vous enregistrez, les jeux et les
        équipes, tournois et matchs esport que vous suivez, ce dont ils doivent
        vous prévenir, et ces notifications (gardées 30 jours), pour les
        afficher sur votre page de compte et dans la cloche. Si vous activez les
        notifications push dans un navigateur, nous gardons aussi l’adresse
        push de ce navigateur et ses clés (et sa langue) pour vous les envoyer ;
        c’est l’éditeur de votre navigateur (Google, Mozilla ou Apple) qui les
        achemine. Désactiver le push, ou supprimer votre compte, l’efface.
      </p>
      <p>
        <strong>Si vous tenez un backlog.</strong> Les jeux de vos listes
        (en cours, prochains, à faire, envies), avec la plateforme et le format
        choisis, et vos parties : terminée ou abandonnée, plateforme, format,
        année (et le jour si vous l’indiquez), heures, note, type de partie, et
        votre avis si vous en écrivez un. Qui peut voir chaque partie est gardé
        aussi. Votre profil (akavish.gg/u/ et une adresse tirée de votre nom
        public) montre chaque partie de votre backlog à qui vous l’avez choisi :
        tout le monde (par défaut), vos amis (les lecteurs que vous suivez et
        qui vous suivent en retour) ou vous seul, avec votre nom public, votre
        badge, votre date d’arrivée, le nombre de vos abonnés et de vos
        abonnements, et vos années en jeux (« Mon année », une page et une image
        tirées de ce que vous montrez). Il demande aux moteurs de recherche de
        ne pas l’indexer. Tout lecteur connecté peut vous suivre ; nous vous
        prévenons dans la cloche (et par push si vous l’avez activé) sauf si
        vous le désactivez, et vous seul voyez la liste de vos abonnés et de vos
        abonnements. Votre nom public peut être trouvé dans la recherche du
        site, et des lecteurs avec des jeux en commun peuvent vous être
        suggérés les uns aux autres, uniquement à partir de ce que chacun montre
        à tout le monde. Sur la fiche d’un
        jeu, votre dernière note compte, sans votre nom, dans la moyenne des
        joueurs, et vos heures d’une partie terminée dans sa durée de vie ; vos
        avis écrits y apparaissent avec votre nom public et votre badge, votre
        note et votre partie, pour les personnes choisies dans « Notes et
        avis » (Tout le monde par défaut, Amis, ou « Moi seul »). Les avis
        peuvent être signalés et sont modérés comme les commentaires. Si vous les
        laissez activées, nous vous prévenons quand un jeu de vos envies sort et
        quand un jeu que vous attendez reçoit une date ou en change (dans la
        cloche, et par push si vous l’avez activé). Quand vous cherchez un jeu, les mots tapés partent vers IGDB
        depuis notre serveur, sans votre nom ; ajouter un jeu pas encore sur
        Akavish crée sa fiche depuis IGDB, et nous notons quel compte l’a
        ajouté (jamais affiché). Vous pouvez tout retirer à tout moment, tout
        télécharger en CSV depuis la page, et supprimer votre compte efface
        tout.
      </p>
      <p>
        <strong>Si vous commentez.</strong> Votre nom public (votre nom
        d’utilisateur, ou votre prénom à défaut), votre commentaire, sa date et
        votre badge sont publics sous l’article. Nous conservons aussi vos likes
        et dislikes, et vos signalements (quel commentaire, le motif, votre
        note). Quand un commentaire est signalé, son texte et le motif sont
        envoyés dans notre salon de modération privé sur Discord, sans aucun
        nom. Quand vous répondez à un commentaire ou l’aimez, son auteur en est
        prévenu dans ses notifications, avec votre nom public (lui seul ; un
        dislike ne prévient personne). Vous pouvez supprimer vos commentaires à
        tout moment. Supprimer
        votre compte supprime tout : un commentaire auquel d’autres ont répondu
        reste affiché « Commentaire supprimé », sans votre nom ni votre texte.
      </p>
      <p>
        <strong>Si vous vous abonnez à la newsletter.</strong> Nous enregistrons
        votre adresse e-mail, la date de votre consentement, l’endroit du site où
        vous vous êtes inscrit et la date de votre confirmation. Rien ne vous est
        envoyé avant que vous ayez cliqué sur le lien de l’e-mail de
        confirmation (double opt-in). L’adresse est stockée dans notre base de
        données (Neon) et les e-mails partent via Resend. Elle ne sert qu’à la
        newsletter : jamais vendue, partagée ni utilisée à des fins
        publicitaires. Chaque newsletter contient un lien de désinscription, et
        se désinscrire supprime votre adresse.
      </p>
      <p>
        <strong>Si vous nous écrivez.</strong> Les messages adressés à une adresse
        @akavish.gg sont redirigés vers une boîte personnelle via Cloudflare Email
        Routing. Nous les conservons le temps nécessaire au traitement de votre
        demande.
      </p>
      <p>
        Nous ne collectons pas sciemment de données concernant les mineurs de
        moins de 15 ans, âge du consentement numérique en France.
      </p>

      <h2>Cookies</h2>
      <p>
        Akavish dépose <strong>uniquement des cookies strictement nécessaires</strong>,
        placés par Clerk pour maintenir votre session et protéger le formulaire de
        connexion. Aucun cookie publicitaire, de profilage ou de mesure
        d’audience — c’est la raison pour laquelle aucun bandeau de consentement
        ne vous est présenté. Notre propre mesure d’audience utilise à la place
        le stockage local de votre navigateur (un nombre aléatoire, voir{' '}
        <a href="#audience">plus haut</a>), dans le cadre de l’exemption de
        consentement que la CNIL accorde à la mesure d’audience qui ne sert qu’au
        site lui-même. Vous pouvez bloquer les cookies dans votre
        navigateur : le site continuera de fonctionner, mais la connexion ne sera
        plus possible.
      </p>
      <p>
        <strong>Vidéos.</strong> Les trailers et autres vidéos des articles sont
        ceux de YouTube. Tant que vous ne lancez pas la lecture, rien n&apos;est
        chargé depuis YouTube : vous voyez une miniature servie par nos propres
        serveurs. Quand vous lancez une vidéo, elle se charge en mode
        confidentialité renforcée de YouTube (<code>youtube-nocookie.com</code>)
        et, à partir de ce moment, YouTube (Google) reçoit votre adresse IP et
        peut enregistrer des données dans votre navigateur, selon sa propre
        politique de confidentialité. Il suffit de ne pas lancer la vidéo pour
        l&apos;éviter.
      </p>
      <p>
        Deux autres retiennent comment vous lisez le site : <code>NEXT_LOCALE</code>{' '}
        (votre langue, anglais ou français) et <code>akavish-region</code>{' '}
        (l’écriture des dates en anglais, à l’anglaise ou à l’américaine). Ils ne
        contiennent rien d’autre, sont déposés d’après la langue de votre
        navigateur lors de votre première visite ou quand vous en choisissez une
        dans le menu des langues, et durent un an. Si vous êtes connecté, la
        langue choisie est aussi enregistrée dans votre compte pour que vos
        autres appareils l’utilisent. Le thème clair ou sombre que vous choisissez
        reste dans votre navigateur (<code>localStorage</code>) et ne nous est
        jamais envoyé. De même pour le bouton esport « Masquer les scores » ; si
        vous êtes connecté, le réglage par défaut choisi sur votre page compte
        est enregistré dans votre compte pour que vos autres appareils
        l’utilisent.
      </p>

      <h2>Destinataires des données</h2>
      <p>
        Nous limitons volontairement le nombre de tiers. Chacun agit sur nos
        instructions, pour la finalité indiquée :
      </p>
      <ProcessorTable lang="fr" />
      <p>
        Plusieurs de ces prestataires sont établis aux États-Unis : vos données
        peuvent donc être transférées hors de l’EEE. Ces transferts reposent sur
        les clauses contractuelles types de la Commission européenne et, le cas
        échéant, sur le cadre de protection des données UE–États-Unis.
      </p>

      <h2>Bases légales</h2>
      <p>
        Servir le site, le sécuriser et le maintenir en état de marche relève de
        notre intérêt légitime à faire fonctionner une publication. Votre compte
        existe parce que vous l’avez demandé : il s’agit de l’exécution d’un
        contrat, tout comme votre backlog, vos commentaires et vos votes. La modération des
        commentaires repose sur notre intérêt légitime à une discussion
        respectueuse et sur notre obligation légale de retirer un contenu
        illicite qui nous est signalé. La newsletter repose sur votre consentement, donné en cochant la
        case du formulaire d’inscription ; vous pouvez le retirer à tout moment
        avec le lien de désinscription ou en nous écrivant. Notre propre mesure
        d’audience repose sur notre intérêt légitime à savoir ce qui est lu ;
        vous pouvez vous y opposer avec le bouton plus haut.
      </p>

      <h2>Durées de conservation</h2>
      <p>
        Mesure d’audience : chaque événement 90 jours, puis seulement des totaux
        par jour, 25 mois au plus ; le nombre aléatoire de votre navigateur est
        renouvelé tous les 13 mois. Les journaux serveur et les rapports d’erreur sont conservés sur une durée
        opérationnelle courte — Sentry conserve les événements 30 jours sur notre
        formule. Les données de compte vivent aussi longtemps que le compte :
        supprimez-le et elles disparaissent. Un commentaire reste jusqu’à ce que
        vous le supprimiez, qu’un modérateur le retire ou que votre compte
        disparaisse ; les signalements partent avec le commentaire. Un
        abonnement à la newsletter est
        conservé jusqu’à votre désinscription, qui le supprime aussitôt ; une
        inscription jamais confirmée est supprimée au bout de 30 jours. Les
        e-mails que vous nous adressez sont conservés le temps utile à
        l’échange.
      </p>

      <h2>Vos droits</h2>
      <p>
        Le RGPD vous permet de demander l’accès à vos données, leur rectification,
        leur effacement, la limitation ou l’opposition à leur traitement, ainsi
        qu’une copie portable. Écrivez à{' '}
        <a href={`mailto:${PUBLISHER.privacyEmail}`}>{PUBLISHER.privacyEmail}</a>{' '}
        : nous répondons sous un mois.
      </p>
      <p>
        Si notre réponse ne vous satisfait pas, vous pouvez introduire une
        réclamation auprès de la{' '}
        <a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">
          CNIL
        </a>
        .
      </p>

      <h2>Modifications</h2>
      <p>
        Cette politique peut évoluer. La date affichée en haut correspond toujours
        à la version en vigueur, et les changements significatifs seront signalés
        sur le site.
      </p>
    </ContentPage>
  )
}

import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { ContentPage } from '@/components/ContentPage'
import { ProcessorTable } from '@/components/ProcessorTable'
import { AnalyticsOptOut } from '@/components/AnalyticsOptOut'
import { LEGAL_LAST_UPDATED, PUBLISHER } from '@/lib/legal'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What data Akavish collects, who processes it, and your rights.',
}

export function PrivacyPage() {
  return (
    <ContentPage title="Privacy Policy" subtitle={`Last updated: ${LEGAL_LAST_UPDATED.en}`}>

      <h2>The short version</h2>
      <p>
        Reading Akavish requires no account and no tracking: the site counts its
        own visits anonymously, with no cookie and no third party (you can opt
        out, see below). We do not sell or
        share your data for advertising, we do not build profiles of readers, and
        we do not use advertising cookies. If you create an account, we hold your
        email address so you can log back in, the articles you save, the games and the esport teams, tournaments and matches you follow, the notifications about them, and your backlog (your list of games) if you keep one. If you subscribe to the newsletter,
        we hold your email address to send it, until you unsubscribe. Nothing
        more.
      </p>

      <h2>Who is responsible</h2>
      <p>
        Akavish is published by {PUBLISHER.name}, who is the data controller for
        the purposes of the GDPR. Contact:{' '}
        <a href={`mailto:${PUBLISHER.privacyEmail}`}>{PUBLISHER.privacyEmail}</a>.
        Publisher and hosting details are on the{' '}
        <Link href="/legal">legal notice</Link>.
      </p>

      <h2>What we collect</h2>
      <p>
        <strong>When you simply read the site.</strong> Our host records standard
        server logs, which include your IP address. We measure audience with
        Vercel Web Analytics, which is cookieless: it counts page views and
        approximate country without identifying you or following you across
        sites. If a page fails, an error report is sent to Sentry — configured to
        exclude your IP address, cookies, headers and any form content.
      </p>
      <p id="audience">
        <strong>Our own audience measurement.</strong> To know which articles are
        read and how readers find us, the site counts its own visits, in our own
        database (Neon), with no third party: the pages you open, whether you read
        an article to the end and for how long, the searches you type, the share
        buttons you use, the page or site you came from, whether you are on a
        phone or a computer, and the site’s language. To tell a returning reader
        from a new one, your browser keeps a random number in its local storage
        (not a cookie), renewed every 13 months. It is never linked to your
        account, your name or your email address, and we do not store your IP
        address for it. We only look at totals. It is off when your browser
        sends Global Privacy Control or Do Not Track, and you can turn it off
        here, for this browser:
      </p>
      <AnalyticsOptOut />
      <p>
        <strong>If you create an account.</strong> Sign-up and login are handled
        by Clerk. It holds your email address and whatever name or avatar you
        choose to provide. If you sign in with Google, Discord, Twitch or X, that
        service tells Clerk your email address, name and avatar, under its own
        privacy policy; we never see your password there. Our own database
        (Neon) keeps a copy of your account’s name, email address and avatar
        as Clerk has them, your role on the site (the badge shown next to your
        name, such as “Author”), the articles you save, the games and the esport
        teams, tournaments and matches you follow, what they should notify you
        of, and those notifications (kept 30 days), so we can show them on your
        account page and in the bell. If you turn push notifications on in a
        browser, we also keep that browser’s push address and its keys (and
        its language) to send them; your browser’s maker (Google, Mozilla or
        Apple) delivers them. Turning push off, or deleting your account,
        deletes it.
      </p>
      <p>
        <strong>If you keep a backlog.</strong> The games in your lists (playing,
        up next, to play, wishlist), with the platform and format you choose, and
        your playthroughs: finished or dropped, platform, format, year (and the
        day if you give it), hours, rating, the kind of run, and your review if
        you write one. Who you choose to show each part to is kept too.
        Your profile (akavish.gg/u/ and an address made from your public name)
        shows each part of your backlog to whom you chose: everyone (the
        default), your friends (readers you follow who follow you back) or only
        you, with your public name, your badge, when you joined, how many follow
        you and how many you follow, and your years in games (&ldquo;My
        year&rdquo;, a page and a picture drawn from what you show). It asks
        search engines not to index it. Anyone signed in can follow you; we tell
        you in the bell (and by push if you turned it on) unless you turn it off,
        and only you see the list of your followers and of whom you follow. Your
        public name can be found in the site search, and readers with games in
        common may be suggested to each other, through what each shows to
        everyone only. On a game&rsquo;s page, your latest
        rating counts, without your name, in the players&rsquo; average, and your
        hours of a finished playthrough in its time to beat; your written reviews
        show there with your public name and badge, your rating and playthrough,
        to the people &ldquo;Ratings and reviews&rdquo; is set for (Everyone by
        default, Friends, or &ldquo;Only me&rdquo;). Reviews can be reported and are
        moderated like comments. If you leave them on, we tell you when a game of
        your wishlist comes out and when a game you wait for gets a release date or
        a new one (in the bell, and by push if you turned it on). When you search for a
        game, the words you type go to IGDB from our server, without your name;
        adding a game that isn&rsquo;t on Akavish yet creates its page from
        IGDB, and we note which account added it (never shown). You can remove
        any of it at any time, download all of it as a CSV file from the page,
        and deleting your account deletes all of it.
      </p>
      <p>
        <strong>If you comment.</strong> Your public name (your username, or
        your first name if you have none), your comment, its date and your badge
        are public under the article. We also keep your likes and dislikes, and
        the reports you make (which comment, the reason, your note). When a
        comment is reported, its text and the reason are sent to our private
        moderation channel on Discord, without anyone&rsquo;s name. When you reply
        to a comment or like it, its author is told in their notifications,
        with your public name (and only them; a dislike tells no one). You can
        delete your own comments at any time. Deleting your account deletes all of it:
        a comment others replied to stays as &ldquo;Comment deleted&rdquo;,
        without your name or your text.
      </p>
      <p>
        <strong>If you subscribe to the newsletter.</strong> We store your email
        address, when you gave your consent, where on the site you signed up, and
        when you confirmed. Nothing is sent until you click the link in the
        confirmation email we send you (double opt-in). The address is stored in
        our database (Neon) and the emails are sent through Resend. It is used
        for the newsletter only: never sold, shared or used for advertising.
        Every newsletter carries an unsubscribe link, and unsubscribing deletes
        your address.
      </p>
      <p>
        <strong>If you email us.</strong> Messages sent to an @akavish.gg address
        are forwarded to a personal mailbox through Cloudflare Email Routing. We
        keep them for as long as needed to deal with your message.
      </p>
      <p>
        We do not knowingly collect anything from children under 15, the age of
        digital consent in France.
      </p>

      <h2>Cookies</h2>
      <p>
        Akavish sets <strong>only strictly necessary cookies</strong>, placed by
        Clerk to keep you signed in and to protect the login form. There are no
        advertising, profiling or audience-measurement cookies — which is why you
        are not greeted by a consent banner. Our own audience measurement uses
        your browser’s local storage instead (a random number, see{' '}
        <a href="#audience">above</a>), within the exemption from consent the
        CNIL grants to audience measurement that only serves the site itself. You can block cookies in your
        browser; the site will still work, but you will not be able to log in.
      </p>
      <p>
        <strong>Videos.</strong> Trailers and other videos in articles are
        YouTube&apos;s. Until you press play, nothing is loaded from YouTube: you
        see a thumbnail served by our own servers. When you press play, the
        video loads in YouTube&apos;s privacy-enhanced mode
        (<code>youtube-nocookie.com</code>), and from then on YouTube (Google)
        receives your IP address and may store data in your browser, under its
        own privacy policy. Not pressing play is all it takes to avoid it.
      </p>
      <p>
        Two more remember how you read the site: <code>NEXT_LOCALE</code> (your
        language, English or French) and <code>akavish-region</code> (whether
        English dates are written the UK or the US way). They hold nothing else,
        are set from your browser&apos;s language on your first visit or when you
        pick one in the language menu, and last a year. If you are signed in, the
        language you pick is also saved in your account so your other devices use
        it. The light or dark theme you pick stays in your browser
        (<code>localStorage</code>), never sent to us. So does the esport
        &ldquo;Hide scores&rdquo; switch; if you are signed in, the default you
        set on your account page is saved in your account so your other devices
        use it.
      </p>

      <h2>Who processes your data</h2>
      <p>
        We keep the list of third parties deliberately short. Each one acts on our
        instructions, for the purpose stated:
      </p>
      <ProcessorTable lang="en" />
      <p>
        Several of these are based in the United States, so your data may be
        transferred outside the EEA. Those transfers rely on the European
        Commission’s Standard Contractual Clauses and, where applicable, the EU–US
        Data Privacy Framework.
      </p>

      <h2>Why we are allowed to do this</h2>
      <p>
        Serving the site and keeping it secure and working rests on our legitimate
        interest in running a functioning publication. Your account exists because
        you asked for it — that is performance of a contract; so are your
        backlog, comments and votes. Moderating comments rests on our legitimate interest
        in a civil discussion and on our legal duty to remove illegal content
        once it is reported to us. The newsletter
        rests on your consent, given by ticking the box on the sign-up form; you
        can withdraw it at any time with the unsubscribe link or by writing to
        us. Our own audience measurement rests on our legitimate interest in
        knowing what is read; you can object to it with the button above.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Audience measurement: each event 90 days, then only daily totals, for
        25 months at most; the random number in your browser is renewed every 13
        months. Server logs and error reports are kept for a short operational period —
        Sentry retains events for 30 days on our plan. Account data lives for as
        long as your account does; delete it and it goes. A comment stays until
        you delete it, a moderator removes it or your account goes; reports go
        with the comment. A newsletter
        subscription is kept until you unsubscribe, which deletes it at once; a
        sign-up you never confirm is deleted after 30 days. Emails you send us
        are kept while the conversation is useful.
      </p>

      <h2>Your rights</h2>
      <p>
        Under the GDPR you may request access to your data, correct it, delete it,
        restrict or object to its processing, and receive a portable copy. Write
        to <a href={`mailto:${PUBLISHER.privacyEmail}`}>{PUBLISHER.privacyEmail}</a>{' '}
        and we will answer within one month.
      </p>
      <p>
        If you are not satisfied with our answer, you may lodge a complaint with
        your national supervisory authority — in France, the{' '}
        <a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">
          CNIL
        </a>
        .
      </p>

      <h2>Changes</h2>
      <p>
        We may revise this policy. The date at the top always reflects the current
        version, and significant changes will be noted on the site.
      </p>
    </ContentPage>
  )
}

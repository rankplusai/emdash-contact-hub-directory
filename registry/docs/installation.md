## Before you start

Your site needs EmDash 1.8.0 or later and a sandbox runner, because plugins from this directory run in one. If your site has a runner already, go to step 1.

A site on Node.js needs these two packages:

```sh
npm install @emdash-cms/sandbox-workerd workerd
```

and this option of EmDash in `astro.config.mjs`:

```js
sandboxRunner: "@emdash-cms/sandbox-workerd/sandbox"
```

Then build and publish the site. **Registry** appears in the admin menu once the runner is in place.

## 1. Install

In your site's admin, open **Registry**, find this plugin and install it. **Contact Hub** appears in the menu.

## 2. Paste the snippet

Copy the snippet from **Setup**. Paste it once into your site's base layout, just before the closing body tag, and publish the site. If someone else built your site, send them the snippet.

## 3. Add your details

Fill in **Business** and **Branches**. Press **Preview on my site** to see them on your own site, then **Show it on my site**.

Later changes need no change to the layout. Visitors see them a minute or so after you press **Publish**.

## Your own form

Put the form in your layout inside `<div data-contact-hub-form hidden>`. Keep the word `hidden`: without it the form stays where it is. Then choose it under **Business**, **Main buttons**.

## If the button does not show

- The plugin is off, or the snippet is missing from the published layout. **Setup** shows both.
- Your site sends a Content Security Policy. It has to allow inline scripts and styles, and requests to the site itself.
- The site is behind a login wall. The snippet asks without cookies or passwords.

## Uninstall

Uninstall the plugin, delete the snippet and publish the site.

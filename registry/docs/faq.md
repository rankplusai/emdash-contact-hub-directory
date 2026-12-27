### Why do I have to paste a snippet?

EmDash does not let plugins from its directory add scripts to your pages. You add the snippet once, and it loads the panel.

### How do I open it from my menu?

Link to `#contact-hub`. For one branch, use a link such as `#contact-hub-branch-chicago`. **Ways to open** lists all your links.

### Why is "Nearest to me" not working?

It needs the visitor's location, and EmDash's default page headers do not allow it. To allow it, have your site send this `Permissions-Policy` header:

`camera=(), microphone=(), geolocation=(self), payment=()`

It replaces EmDash's default header, so keep the other restrictions in it.

### Is the visitor's location stored?

No. It is used only when the visitor presses "Nearest to me", and stays in their browser.

### Who receives messages from my form?

Whoever receives them now. The panel only shows your form. The plugin does not read, store or send messages.

### Does it work with cached pages?

Yes. Open or closed is worked out in the visitor's browser.

### Who can see my private preview link?

Anyone you give it to, for one hour. A new link ends the one before it.

### Does anything leave the browser?

The plugin asks no outside service. Links such as WhatsApp or Google Maps open only when a visitor presses them.

### Can I move to the npm package, or back?

Yes. They keep separate settings, so use only one. Remove the one you have, delete its snippet if you pasted one, and enter your details again.

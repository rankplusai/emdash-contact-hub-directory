import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { CATALOG } from "../../core/src/generated/catalog.registry";
import { CONFIG_CACHE, configRoute, draftRoute, liveSettings, PANEL_CACHE, panelRoute } from "../../core/src/handlers";
import { setCatalog } from "../../core/src/i18n";
import { schemaFor } from "../../core/src/schema";
import { screen, type ScreenHost } from "./screens/index";

setCatalog(CATALOG);

const hostOf = (ctx: PluginContext): ScreenHost => ({
	settings: ctx.settings,
	kv: ctx.kv,
	pluginId: ctx.plugin.id,
	siteName: ctx.site?.name ?? "",
});

const plugin: SandboxedPlugin = {
	hooks: {
		// The branches for search engines. A page never fails because of it.
		"page:metadata": {
			handler: async ({ page }, ctx) => {
				try {
					const { origin } = new URL(page.url);
					const graph = schemaFor(await liveSettings(hostOf(ctx)), { origin, path: page.path, locale: page.locale, siteName: page.siteName ?? ctx.site?.name });
					return graph && { kind: "jsonld", id: "rpch", graph: graph as Record<string, unknown> };
				} catch {
					return null;
				}
			},
		},
	},
	routes: {
		// Public, because every visitor's page asks for them.
		config: {
			public: true,
			methods: ["GET"],
			request: { body: "none" },
			cacheControl: CONFIG_CACHE,
			handler: async (routeCtx, ctx) => configRoute(hostOf(ctx), routeCtx.request.url),
		},
		panel: {
			public: true,
			methods: ["GET"],
			request: { body: "none" },
			cacheControl: PANEL_CACHE,
			handler: async (routeCtx) => panelRoute(routeCtx.request.url),
		},
		// Public too, but it answers only whoever holds the owner's private link.
		draft: {
			public: true,
			methods: ["GET"],
			request: { body: "none" },
			cacheControl: "private, no-store",
			handler: async (routeCtx, ctx) => draftRoute(hostOf(ctx), routeCtx.request.url),
		},
		admin: {
			permission: "plugins:manage",
			handler: async (routeCtx, ctx) => screen(hostOf(ctx), routeCtx.input, routeCtx.ui, routeCtx.request.url),
		},
	},
};

export default plugin;

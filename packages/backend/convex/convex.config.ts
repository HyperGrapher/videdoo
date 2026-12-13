import prosemirrorSync from '@convex-dev/prosemirror-sync/convex.config.js';
import { defineApp } from 'convex/server';

const app = defineApp();
// Shared notes and the notebook: Tiptap documents synced through Convex.
app.use(prosemirrorSync);

export default app;

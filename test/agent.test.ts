// The tool on a real server with real session workers, and a model that says what the test tells it to: the questions
// reach the person, the call waits (through a restart too), and what they answered is its result.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type JsonValue,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { ASK_TOOL } from "../tool-name.ts";

// A copy, as people get it: a Pi takes no plugin from a folder it runs in itself (`node_modules`).
const ROOT = join(realpathSync(mkdtempSync(join(tmpdir(), "pi-ask-plugin-"))), "pi-ask");
cpSync(fileURLToPath(new URL("../", import.meta.url)), ROOT, {
	recursive: true,
	filter: (from) => !["node_modules", ".git", "test"].includes(basename(from)),
});
after(() => rmSync(dirname(ROOT), { recursive: true, force: true }));

const QUESTIONS: JsonValue = [
	{ question: "Which way?", kind: "one", options: [{ label: "North", recommended: true }, { label: "South" }] },
	{ question: "Sure?", kind: "confirm" },
];

let t: TestServer;
let owner: PagePerson;
let folder: string;
beforeEach(async () => {
	folder = realpathSync(mkdtempSync(join(tmpdir(), "pi-ask-")));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
});
afterEach(async () => {
	await t?.close(context);
	rmSync(folder, { recursive: true, force: true });
});

const as = async <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	(await t.client(owner, context)).root(fn, context);

/** A session whose model asks `questions` and then says "Done.", told to begin. */
async function asking(questions: JsonValue): Promise<SessionId> {
	const by = { kind: "person", person: owner.person } as const;
	const home = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const input = { folder: ids.folder(folder) };
		return (await makeWorkspace(things, Project, { workspace: pi, name: "Home", input, by }, ctx)).workspace;
	}, context);
	const script = [callAnswer(ASK_TOOL, { questions }), "Done."];
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: home, name: "Asking", input: { model }, by },
			ctx,
		);
		return sessionOf(made.workspace);
	}, context);
	await as(async (ctx) => {
		const feed = await mainOf(session, ctx);
		await withTicks(feed, "send")?.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
	return session;
}

async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent", ctx))).rows;
	const thing = row === undefined ? undefined : idOf(AgentKind, row);
	assert.ok(thing);
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing });
	const conversation = await until(agent.main, (key) => key !== null, within("the conversation", ctx));
	assert.ok(conversation);
	return ctx.get(AgentConversation, { session, conversation });
}

/** What the call of the tool answered the model, once the run is over. */
const result = (session: SessionId): Promise<string> =>
	as(async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read");
		assert.ok(read);
		const done = (view: unknown) =>
			(view as ConversationView | null)?.entries.some(
				({ kind, model }) => kind === "pi.assistant" && JSON.stringify(model).includes("Done."),
			) ?? false;
		const view = (await until(read.view, done, within("the answer", ctx))) as ConversationView;
		const message = view.entries.filter(({ kind }) => kind === "pi.tool-result").at(-1)?.model?.[0];
		assert.equal(message?.role, "toolResult");
		return message?.role === "toolResult"
			? message.content.map((part) => (part.type === "text" ? part.text : "")).join("")
			: "";
	});

/** The questions the owner is asked: waits for them. */
const asked = () =>
	as(async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			for (;;) {
				const seen = inbox.revision.value;
				const [row] = (await inbox.actionablePage({ limit: 10 }, ctx)).rows;
				if (row !== undefined) return row;
				await until(inbox.revision, (now) => now !== seen, within("the questions", ctx));
			}
		} finally {
			await watching.stop();
		}
	});
const waiting = () => as(async (ctx) => (await ctx.get(RequestInbox, {})).count({}, ctx));
const reply = (request: Awaited<ReturnType<typeof asked>>["request"], answers: JsonValue) =>
	as(async (ctx) => (await ctx.get(Request, { request })).answer?.({ answer: { answers } }, ctx));

it("waits for the answers and gets them as the call's result", async () => {
	const session = await asking(QUESTIONS);
	const { request, description } = await asked();
	assert.equal(description, "2 questions");
	await assert.rejects(reply(request, [{ picked: ["East"] }, { picked: ["Yes"] }]), "an option nobody offered");
	await assert.rejects(reply(request, [{ picked: ["North"] }]), "a question left out");
	await reply(request, [{ picked: [], text: "West" }, { picked: ["Yes"] }]);
	assert.match(await result(session), /Which way\?\n.*own words: West\n2\. Sure\?\n.*Yes/);
});

it("says that nothing was approved when the person goes back to the chat", async () => {
	const session = await asking([{ question: "Delete it?", kind: "confirm" }]);
	const { request, description } = await asked();
	assert.equal(description, "Delete it?");
	await as(async (ctx) => (await ctx.get(Request, { request })).decline?.({}, ctx));
	assert.match(await result(session), /Nothing was approved/);
});

it("still gets the answers after Pi restarted, having asked once", async () => {
	const session = await asking(QUESTIONS);
	const { request } = await asked();
	t = await t.restart(context);
	assert.equal(await waiting(), 1);
	await reply(request, [{ picked: ["South"] }, { picked: ["No"] }]);
	assert.match(await result(session), /South\n2\. Sure\?\n.*No/);
	assert.equal(await waiting(), 0);
});

it("asks nobody a question that makes no sense, and says how to mend it", async () => {
	const session = await asking([{ question: "Which?", kind: "one", options: [{ label: "Only" }] }]);
	assert.match(await result(session), /at least two options/);
	assert.equal(await waiting(), 0);
});

it("takes the questions back when the run is stopped", async () => {
	const session = await asking(QUESTIONS);
	const { request } = await asked();
	await as(async (ctx) => {
		await withTicks(await mainOf(session, ctx), "stop")?.abort(ctx);
	});
	await as(async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		while ((await inbox.count({}, ctx)) > 0) {
			const seen = inbox.revision.value;
			await until(inbox.revision, (now) => now !== seen, within("the questions to go", ctx));
		}
		await watching.stop();
		const read = (await ctx.get(Request, { request })).read;
		assert.equal((await read?.({}, ctx))?.outcome?.kind, "closed");
	});
});

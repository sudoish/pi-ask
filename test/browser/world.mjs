// A throwaway Pi with this plugin and the Vim keys plugin, a model that asks what a message tells it to, and a browser
// on it. Everything lives in a temporary folder, the home folder included, and goes with `close`.

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";

const PLUGIN = fileURLToPath(new URL("../../", import.meta.url));
/** Which Pi Roam: the one of `devDependencies`, or another's `dist/pi-roam.js`. */
const PI = process.env.PI_ROAM_CLI ?? join(PLUGIN, "node_modules/@earendil-works/pi-roam/dist/pi-roam.js");
const VIM = process.env.PI_VIM ?? join(homedir(), "dev/pi-vim");

const textOf = (content) =>
	typeof content === "string" ? content : (content ?? []).map(({ text }) => text ?? "").join("\n");

/** An OpenAI-compatible model: "Ask: <JSON>" calls the tool with it, the tool's answer it only repeats. */
async function startModel(heard) {
	const server = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk) => {
			body += chunk;
		});
		request.on("end", () => {
			const { messages, tools } = JSON.parse(body);
			const last = messages.at(-1);
			response.writeHead(200, { "content-type": "text/event-stream" });
			const send = (delta, finish = null) =>
				response.write(
					`data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "demo", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`,
				);
			const asked = last.role === "user" ? /^Ask: (.+)$/m.exec(textOf(last.content))?.[1] : undefined;
			// What is new since the model's last turn: a tool's answer, and maybe a message written while it waited.
			const fresh = messages.slice(messages.findLastIndex(({ role }) => role === "assistant") + 1);
			const told = fresh.filter(({ role }) => role === "tool").map(({ content }) => textOf(content));
			const written = fresh.filter(({ role }) => role === "user").map(({ content }) => textOf(content));
			if (told.length > 0) heard.answers.push([...told, ...written].join("\n---\n"));
			if (asked !== undefined) {
				heard.offered = tools?.some((tool) => tool.function?.name === "questions__ask") ?? false;
				const call = { name: "questions__ask", arguments: asked };
				const id = `call-${messages.length}`;
				send({ role: "assistant", tool_calls: [{ index: 0, id, type: "function", function: call }] });
				send({}, "tool_calls");
			} else {
				send({ role: "assistant", content: last.role === "tool" ? "Got it." : "The parser is ready." });
				send({}, "stop");
			}
			response.end("data: [DONE]\n\n");
		});
	});
	await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
	return { server, port: server.address().port };
}

export async function startWorld() {
	if (!existsSync(join(VIM, "plugin.json")))
		throw new Error(`no Vim keys plugin in ${VIM}: name its folder in PI_VIM`);
	const root = realpathSync(mkdtempSync(join(tmpdir(), "pi-ask-")));
	const [home, pi] = [join(root, "home"), join(root, "pi")];
	for (const each of [home, pi]) mkdirSync(each, { mode: 0o700 });
	const env = { ...process.env, HOME: home };
	for (const name of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME"]) delete env[name];
	const heard = { answers: [], offered: false };
	const model = await startModel(heard);
	const provider = {
		baseUrl: `http://127.0.0.1:${model.port}/v1`,
		api: "openai-completions",
		apiKey: "none",
		models: [{ id: "demo-model" }],
	};
	writeFileSync(join(pi, "models.json"), JSON.stringify({ providers: { demo: provider } }));
	const cli = (...args) => {
		const { stdout, stderr, status } = spawnSync(process.execPath, [PI, ...args, "--dir", pi], {
			env,
			encoding: "utf8",
		});
		if (status !== 0) throw new Error(`pi-roam ${args[0]} failed\n${stdout}${stderr}`);
		return stdout;
	};
	const server = spawn(process.execPath, [PI, "server", "--dir", pi, "--port", "0"], { env });
	let said = "";
	const link = await new Promise((ready, failed) => {
		const read = (chunk) => {
			said += chunk;
			const found = said.match(/http\S+owner\S+/);
			if (found) ready(found[0]);
		};
		server.stdout.on("data", read);
		server.stderr.on("data", read);
		server.once("exit", () => failed(new Error(`the server didn't start\n${said}`)));
	});
	const close = async () => {
		server.removeAllListeners("exit");
		const gone = new Promise((done) => server.once("exit", done));
		server.kill();
		await gone;
		model.server.close();
		rmSync(root, { recursive: true, force: true });
	};
	// The author's own Vim keys, Space for the leader included.
	cpSync(join(VIM, "examples/sudoish.jsonc"), join(pi, "sudoish.vim.json"));
	try {
		for (const [name, folder] of [
			["pi-ask", PLUGIN],
			["pi-vim", VIM],
		]) {
			// Copies, as people get them: a Pi takes no plugin from a folder it runs in itself (`node_modules`).
			const filter = (from) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(from);
			cpSync(folder, join(root, name), { recursive: true, filter });
			cli("plugin", "install", join(root, name), "--yes");
		}
	} catch (error) {
		await close();
		throw error;
	}
	const { origin } = new URL(link);
	return {
		heard,
		open: async (engine, options = {}) => {
			const browser = await (engine === "webkit" ? webkit : chromium).launch();
			const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
			const page = await context.newPage();
			const errors = [];
			page.on("pageerror", (error) => errors.push(error.message));
			// An owner's link signs in once: a new one for each page.
			await page.goto(cli("start").match(/http\S+owner\S+/)[0]);
			await page.waitForURL((url) => !url.pathname.includes("sign-in"));
			return { browser, page, errors, app: `${origin}/?app=pi.coding.app` };
		},
		close,
	};
}

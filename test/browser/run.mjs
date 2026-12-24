// The questions in a real browser on a real Pi, answered with Vim keys (the pi-vim plugin, unchanged) and with a mouse.
// `npm run test:browser`, or with engines: `… -- webkit`. `PI_SHOTS=<folder>` keeps pictures.

import { join } from "node:path";
import { startWorld } from "./world.mjs";

const engines = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["webkit", "chromium"];
const SHOTS = process.env.PI_SHOTS;
const ASK = {
	title: "Before I set up the parser",
	questions: [
		{
			question: "Which parser should I use?",
			detail: "Both read the files we have.",
			kind: "one",
			options: [
				{
					label: "Recursive descent",
					description: "No dependency, and the errors stay ours to word.",
					recommended: true,
				},
				{ label: "A generated one", description: "Less code to write, one more build step." },
			],
		},
		{
			question: "What should it cover first?",
			kind: "many",
			options: [
				{ label: "Expressions", recommended: true },
				{ label: "Types", recommended: true },
				{ label: "Macros" },
			],
		},
		{ question: "Delete the old parser too?", kind: "confirm" },
		{ question: "What should the module be called?", kind: "text" },
	],
};
const world = await startWorld();
let failures = 0;

const look = (page) =>
	page.evaluate(() => {
		const cards = [...document.querySelectorAll('[data-transcript-entry="pi.things.request"]')];
		const card = cards.at(-1);
		const at = document.activeElement;
		const field = at?.matches("[data-sudoish-vim-field]") ? at.querySelector("input, textarea") : at;
		return {
			mode: document.querySelector("[data-sudoish-vim]")?.dataset.sudoishVim,
			keys: document.querySelector("[data-sudoish-vim-keys]")?.innerText ?? "",
			open: cards.filter((each) => each.querySelector("form")).length,
			step: card?.querySelector("[data-ask-step]")?.dataset.askStep ?? "",
			on:
				field?.getAttribute("data-ask-choice") ??
				(field?.hasAttribute("data-ask-own") ? "field" : (at?.innerText ?? "").trim().split("\n")[0]),
			picked: [...(card?.querySelectorAll('[data-ask-choice][aria-checked="true"]') ?? [])].map(
				(each) => each.dataset.askChoice,
			),
			told: card?.querySelector("[data-ask-told]")?.innerText.replace(/\s+/g, " ") ?? "",
			chips: [...(card?.querySelectorAll("form label") ?? [])].filter((each) =>
				each.innerText.includes("Recommended"),
			).length,
			inComposer: at?.closest("[data-message]") != null,
		};
	});

async function run(engine) {
	const { browser, page, errors, app } = await world.open(engine);
	let checks = 0;
	const press = async (...keys) => {
		for (const key of keys) await page.keyboard.press(key);
	};
	/** Waits for `holds`, up to 10 s: a slow machine is no failure. */
	const check = async (what, holds) => {
		checks++;
		let seen;
		for (let i = 0; i < 100; i++) {
			seen = await look(page);
			if (holds(seen)) return seen;
			await page.waitForTimeout(100);
		}
		failures++;
		console.log(`  ✖ ${engine}: ${what}\n    ${JSON.stringify(seen)}`);
		return seen;
	};
	const answered = async (what, holds) => {
		checks++;
		for (let i = 0; i < 100 && world.heard.answers.length === 0; i++) await page.waitForTimeout(100);
		const got = world.heard.answers.shift() ?? "nothing";
		if (!holds(got)) {
			failures++;
			console.log(`  ✖ ${engine}: ${what}\n    ${JSON.stringify(got)}`);
		}
	};
	const shot = async (name) => {
		if (SHOTS) await page.screenshot({ path: join(SHOTS, `${engine}-${name}.png`) });
	};
	const ask = async (input) => {
		await page.locator("[data-message]").first().click();
		await page.keyboard.insertText(`Ask: ${JSON.stringify(input)}`);
		await press("Enter");
		await check("the questions show", ({ open }) => open === 1);
	};

	await page.goto(app);
	await page.locator("[data-message]").first().waitFor();
	await ask(ASK);
	await check("a card that appears leaves the keyboard where it is", ({ inComposer }) => inComposer);
	checks++;
	if (!world.heard.offered) {
		failures++;
		console.log(`  ✖ ${engine}: the model is offered the tool`);
	}

	// Vim keys, from normal mode to the last answer.
	await press("Escape", "g", "r");
	await check(
		"g r: the first choice, not picked, the recommendation marked",
		({ on, picked, step, chips }) => on === "Recursive descent" && picked.length === 0 && step === "1" && chips === 1,
	);
	await shot("1-one");
	await press("j");
	await check("j moves without picking", ({ on, picked }) => on === "A generated one" && picked.length === 0);
	await press("k", "Enter");
	await check("Enter picks, and stays", ({ picked, step }) => picked.join() === "Recursive descent" && step === "1");
	await press("Enter");
	await check(
		"Enter again goes on, the keyboard on the next first choice",
		({ step, on, mode, told }) =>
			step === "2" && on === "Expressions" && mode === "normal" && told.includes("Recursive descent"),
	);
	await press("Space", "j", "j", "Space");
	await check(
		"Space picks several, though it is the leader",
		({ picked, keys }) => picked.join() === "Expressions,Macros" && keys === "",
	);
	await shot("2-many");
	await press("Space");
	await check("and takes one back", ({ picked }) => picked.join() === "Expressions");
	await press("j", "Space", "Enter");
	await check(
		"something else, without its words: into its field",
		({ on, mode, step }) => on === "field" && mode === "insert" && step === "2",
	);
	await page.keyboard.type("Comments");
	await press("Escape");
	await check(
		"Esc leaves the field, not the question",
		({ mode, on, step }) => mode === "normal" && on === "field" && step === "2",
	);
	await press("Enter");
	await check(
		"Enter goes on: yes or no",
		({ step, on, picked }) => step === "3" && on === "Yes" && picked.length === 0,
	);
	await shot("3-confirm");
	await press("G", "h");
	await check("G and h: Back", ({ on }) => on === "Back" || on === "Reply in chat");
	if ((await look(page)).on === "Reply in chat") await press("l");
	await press("Enter");
	await check("Back keeps what was picked", ({ step, picked }) => step === "2" && picked.join() === "Expressions,");
	await press("Enter");
	await check("and on again", ({ step }) => step === "3");
	await press("g", "g", "j", "Enter", "Enter");
	await check(
		"a written one: ready to type",
		({ step, on, mode }) => step === "4" && on === "field" && mode === "insert",
	);
	await page.keyboard.type("parser");
	await shot("4-text");
	await press("Escape", "Enter");
	await check(
		"Enter sends, and the card keeps the answers",
		({ open, told }) => open === 0 && told.includes("Comments") && told.includes("parser"),
	);
	await answered("the agent gets them all", (got) =>
		/→ Recursive descent\n[\s\S]*→ Expressions\n.*own words: Comments\n[\s\S]*→ No\n[\s\S]*→ parser/.test(got),
	);
	await page.getByText("Got it.").first().waitFor();
	await shot("5-sent");
	checks++;
	if ((await page.getByText("questions__ask").count()) > 0) {
		failures++;
		console.log(`  ✖ ${engine}: the tool's own name shows`);
	}
	await check("back to reading", ({ mode }) => mode === "normal");

	// One question by mouse, and back to the chat instead of answering.
	await ask({
		questions: [
			{
				question: "Push it?",
				kind: "confirm",
				options: [{ label: "Push it" }, { label: "Keep it local", recommended: true }],
			},
		],
	});
	await page.getByText("Keep it local").last().click();
	await check("a click picks", ({ picked, step }) => picked.join() === "Keep it local" && step === "");
	await page.getByRole("button", { name: "Send", exact: true }).last().click();
	await answered("the agent gets it", (got) => got.includes("→ Keep it local"));
	await check("sent", ({ open }) => open === 0);
	await ask({ questions: [{ question: "Again?", kind: "confirm" }] });
	await page.locator("[data-message]").first().click();
	await page.keyboard.insertText("Actually, wait");
	await press("Enter");
	await page.waitForTimeout(1500);
	await check("a message written meanwhile answers nothing", ({ open }) => open === 1);
	checks++;
	if (world.heard.answers.length > 0) {
		failures++;
		console.log(`  ✖ ${engine}: the agent waits on, a message or not`);
	}
	await page.getByRole("button", { name: "Reply in chat" }).last().click();
	await answered(
		"the agent is told nothing was approved, and gets the message",
		(got) => got.includes("Nothing was approved") && got.includes("Actually, wait"),
	);
	await check("closed", ({ open }) => open === 0);

	checks++;
	if (errors.length > 0) {
		failures++;
		console.log(`  ✖ ${engine}: errors on the page\n    ${errors.join("\n    ")}`);
	}
	console.log(`${engine}: ${checks} checks`);
	await browser.close();
}

try {
	for (const engine of engines) await run(engine);
} finally {
	await world.close();
}
console.log(failures === 0 ? "all good" : `${failures} failed`);
process.exit(failures === 0 ? 0 : 1);

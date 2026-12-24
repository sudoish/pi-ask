import assert from "node:assert/strict";
import { it } from "node:test";
import { answers, type Question, toldAnswers, wrongQuestions } from "../questions.ts";

const one: Question = { question: "Which?", kind: "one", options: [{ label: "A", recommended: true }, { label: "B" }] };
const many: Question = { ...one, kind: "many" };
const confirm: Question = { question: "Go?", kind: "confirm" };
const text: Question = { question: "Why?", kind: "text" };

it("says what is wrong with a question", () => {
	assert.equal(wrongQuestions([one, many, confirm, text]), undefined);
	assert.match(wrongQuestions([one, { question: "?", kind: "one" }]) ?? "", /questions\[1\].*two options/);
	assert.match(wrongQuestions([{ ...one, kind: "text" }]) ?? "", /takes no options/);
	assert.match(wrongQuestions([{ ...confirm, options: [{ label: "Go" }] }]) ?? "", /exactly two/);
	assert.match(wrongQuestions([{ ...one, options: [{ label: "A" }, { label: "A " }] }]) ?? "", /same label/);
	const both = [
		{ label: "A", recommended: true },
		{ label: "B", recommended: true },
	];
	assert.match(wrongQuestions([{ ...one, options: both }]) ?? "", /at most/);
	assert.equal(wrongQuestions([{ ...many, options: both }]), undefined);
});

it("takes only an answer the question offers", () => {
	assert.ok(answers(one, { picked: ["A"] }));
	assert.ok(answers(one, { picked: [], text: "neither" }));
	assert.ok(answers(many, { picked: ["A", "B"], text: "and C" }));
	assert.ok(answers(confirm, { picked: ["No"] }));
	assert.ok(answers(text, { picked: [], text: "because" }));
	for (const [question, answer] of [
		[one, undefined],
		[one, { picked: [] }],
		[one, { picked: ["C"] }],
		[one, { picked: ["A", "B"] }],
		[one, { picked: ["A"], text: "too" }],
		[one, { picked: [], text: " " }],
		[many, { picked: [] }],
		[many, { picked: ["A", "A"] }],
		[many, { picked: ["A"], text: "" }],
		[confirm, { picked: [], text: "maybe" }],
		[text, { picked: [], text: " " }],
	] as const)
		assert.ok(!answers(question, answer), JSON.stringify([question.kind, answer]));
});

it("tells the model whose words they are", () => {
	assert.equal(
		toldAnswers(
			[many, text],
			[
				{ picked: ["A"], text: "and C" },
				{ picked: [], text: "because" },
			],
		),
		"1. Which?\n   → A\n   → In their own words: and C\n2. Why?\n   → because",
	);
});

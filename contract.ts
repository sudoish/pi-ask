// The request a person answers in the conversation or in their Inbox: some questions, asked one after another. Raised by
// the agent's tool (`worker.ts`), which waits for it: `notice: false`, so the answer is the call's result and starts no
// turn of its own.

import { arr, bool, described, obj, oneOf, opt, participant, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";
import { answers } from "./questions.ts";

const OptionRow = obj({
	label: described(str({ min: 1, max: 200, pattern: "\\S" }), "The option in a few words. Never write (recommended)."),
	description: opt(described(str({ max: 600 }), "What picking it means, or why it is recommended: one sentence.")),
	recommended: opt(described(bool(), "Marks what you would pick.")),
});

const QuestionRow = obj({
	question: described(str({ min: 1, max: 600, pattern: "\\S" }), "The question, short and whole."),
	detail: opt(described(str({ max: 2000 }), "What they need to know to decide, if the question doesn't say it.")),
	kind: described(
		oneOf("one", "many", "confirm", "text"),
		"one: pick one option. many: pick any number. confirm: yes or no. text: a written answer.",
	),
	options: opt(
		described(
			arr(OptionRow, { max: 12 }),
			"For one and many: two or more, the recommended first. For confirm: none, or two with labels that say what happens.",
		),
	),
});

export const QuestionFields = {
	title: opt(described(str({ max: 200 }), "With several questions: what they are about, in a few words.")),
	questions: described(arr(QuestionRow, { min: 1, max: 10 }), "Shown one at a time, in this order."),
};

export const Answers = obj({
	answers: arr(obj({ picked: arr(str({ max: 200 }), { max: 12 }), text: opt(str({ max: 10_000 })) }), { max: 10 }),
});

export const Ask = askPlugin.request("questions", {
	version: 1,
	input: obj(QuestionFields),
	answer: Answers,
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("title"),
	describe: ({ title, questions }) =>
		questions.length === 1 ? (questions[0]?.question ?? "") : (title ?? `${questions.length} questions`),
	validateAnswer: ({ questions }, given) => {
		if (given.answers.length !== questions.length || !questions.every((each, at) => answers(each, given.answers[at])))
			throw new Error("Every question needs an answer it offers.");
	},
});

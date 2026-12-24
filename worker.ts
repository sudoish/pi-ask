// The agent's side: `questions__ask`, offered to the model beside read and bash, and a word in its prompt on when to use
// it. A call raises the questions and parks: it holds no process, outlives a restart, and runs again once they are
// answered, with the answers as its result.

import {
	type Context,
	checkValue,
	defineFacet,
	invalid,
	obj,
	type RequestId,
	SessionRequestWrites,
	type Static,
} from "@earendil-works/pi-roam/v1";
import {
	chord,
	defineExtension,
	RequestSettled,
	type RequestSettledValue,
	raiseAsAgents,
	section,
} from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { Answers, Ask, QuestionFields } from "./contract.ts";
import { askPlugin } from "./plugin.ts";
import { type Question, toldAnswers, wrongQuestions } from "./questions.ts";
import { ASK_TOOL } from "./tool-name.ts";

const WHEN = `When you need something from the person before you go on (a confirmation, a choice, several picks, a few words), call \`${ASK_TOOL}\` instead of writing the question in your answer: they pick in the chat instead of typing. That holds for every question that would end your answer, an offer to do more included, and for a skill that says to ask. Prefer it to \`pi__things__workspace__ask\`.
- Ask all you need now in one call. A question whose wording depends on an earlier answer goes in a later call.
- Mark the option you would pick as \`recommended\`, put it first and say why in its \`description\`. Recommend nothing when you have no view.
- They can always answer in their own words or go back to the chat, so add no "Other" option.
- Say what you found in your answer before the call; the question itself stays short.
- This is how to ask, not a reason to ask more: what you can decide or look up yourself, don't ask.`;

const TOLD = {
	declined:
		"They closed the questions to reply in the chat instead. Nothing was approved or chosen. Don't ask again: end your turn and wait for their message.",
	expired: "Nobody answered in time. Nothing was approved or chosen.",
	closed: "The questions were withdrawn before an answer. Nothing was approved or chosen.",
} as const;

const said = (text: string) => ({ output: [{ type: "text" as const, text }] });

function told(questions: readonly Question[], { status, result }: RequestSettledValue): string {
	if (status !== "resolved") return TOLD[status];
	if (checkValue(Answers, result) !== undefined) return "The answer can't be read. Ask again.";
	return toldAnswers(questions, (result as Static<typeof Answers>).answers);
}

const withdraw = (request: RequestId, context: Context) =>
	chord(async (ctx) => {
		const worker = ctx.principal;
		if (worker?.kind !== "worker") return;
		await (await ctx.get(SessionRequestWrites, { session: worker.session })).withdraw({ request }, ctx);
	}, context);

const askTool = defineTool({
	name: ASK_TOOL,
	direct: true,
	callers: ["model"],
	scope: "main",
	description:
		"Asks the person one or more questions they answer by picking, shown one at a time in the chat, and waits for the " +
		"answers. Use it for every confirmation, choice or short answer you need from them.",
	parameters: obj(QuestionFields),
	// The same call raises the same request again, so a run cut off before it parked asks nothing twice.
	replay: "safe",
	execute: async (input, api, context) => {
		const wrong = wrongQuestions(input.questions);
		if (wrong !== undefined) throw invalid("args", wrong);
		const { request, status } = await raiseAsAgents(Ask, { input, why: "" }, context);
		const settled = await api.readSignal(RequestSettled, request, context);
		if (settled?.kind === "value") return said(told(input.questions, settled.value));
		// Closed with no word to come, such as a session archived meanwhile.
		if (status !== "open" && status !== "resolved") return said(TOLD[status]);
		return { kind: "sleep" as const, checkpoint: { request }, signals: [RequestSettled.key(request)] };
	},
	// Stopped while it waits: nobody is left asked.
	cancel: async (_input, api, context) => {
		const asked = api.checkpoint as { readonly request: RequestId } | undefined;
		if (asked !== undefined) await withdraw(asked.request, context);
	},
});

export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [
		defineExtension({
			name: askPlugin.id("agent"),
			tools: [askTool],
			sections: [
				section("questions", ({ agent }) => (agent.tools.some(({ name }) => name === ASK_TOOL) ? WHEN : undefined)),
			],
		}),
	]);
});

// On the page: the questions' form, in the conversation and in the Inbox, and the words for the tool's call.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { requestForm } from "@earendil-works/pi-roam/v1/web";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { Ask } from "./contract.ts";
import { messages } from "./messages.ts";
import { QuestionsForm } from "./questions-form.tsx";
import { ASK_TOOL } from "./tool-name.ts";

export default defineFacet((_host, self) => {
	// `keepDraft`: another request's news rereads this one, and must not take the keyboard from a choice.
	requestForm(self, Ask, QuestionsForm, { keepDraft: true });
	toolCard(self, ASK_TOOL, {
		describe: () => ({ kind: "tool", verb: messages.message("asked") }),
		running: () => ({ kind: "tool", verb: messages.message("asking") }),
		summary: (count, place) => ({ message: messages.message("askedTimes", count, place), count }),
	});
	self.contribute(Translations, messages.translations);
});

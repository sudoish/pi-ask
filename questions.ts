// What a question is, what an answer to it is, and which of either makes no sense. Pure: the server, the agent's tool
// and the page all read it.

export type Option = {
	readonly label: string;
	readonly description?: string | undefined;
	readonly recommended?: boolean | undefined;
};
export type Kind = "one" | "many" | "confirm" | "text";
export type Question = {
	readonly question: string;
	readonly detail?: string | undefined;
	readonly kind: Kind;
	readonly options?: readonly Option[] | undefined;
};
/** `picked`: the labels picked; `text`: words of the person's own, beside them or instead. */
export type Answer = { readonly picked: readonly string[]; readonly text?: string | undefined };

export const NOTHING: Answer = { picked: [] };

const YES_NO: readonly Option[] = [{ label: "Yes" }, { label: "No" }];

/** The options to pick from: a confirmation without its own has Yes and No. */
export const optionsOf = ({ kind, options = [] }: Question): readonly Option[] =>
	kind === "text" ? [] : kind === "confirm" && options.length === 0 ? YES_NO : options;

/** Whether a person may answer in words of their own beside the options. */
export const takesOther = (question: Question): boolean => question.kind === "one" || question.kind === "many";

/** What is wrong with the questions an agent asks, said so that it can mend them; `undefined`: nothing. */
export function wrongQuestions(questions: readonly Question[]): string | undefined {
	for (const [index, question] of questions.entries()) {
		const { kind, options = [] } = question;
		const wrong = (what: string) => `questions[${index}]: ${what}`;
		if (kind === "text" && options.length > 0)
			return wrong('a "text" question takes no options; use "one" or "many"');
		if ((kind === "one" || kind === "many") && options.length < 2)
			return wrong(`"${kind}" needs at least two options`);
		if (kind === "confirm" && options.length !== 0 && options.length !== 2)
			return wrong('"confirm" takes no options (Yes and No) or exactly two');
		if (new Set(options.map(({ label }) => label.trim())).size !== options.length)
			return wrong("two options have the same label");
		if (kind !== "many" && options.filter(({ recommended }) => recommended === true).length > 1)
			return wrong("recommend one option at most");
	}
	return undefined;
}

/** Whether `answer` answers `question`. */
export function answers(question: Question, answer: Answer | undefined): boolean {
	if (answer === undefined) return false;
	const text = (answer.text ?? "").trim();
	const { picked } = answer;
	if (question.kind === "text") return picked.length === 0 && text !== "";
	const labels = optionsOf(question).map(({ label }) => label);
	if (new Set(picked).size !== picked.length || picked.some((each) => !labels.includes(each))) return false;
	if (answer.text !== undefined && (text === "" || !takesOther(question))) return false;
	const count = picked.length + (answer.text === undefined ? 0 : 1);
	return question.kind === "many" ? count > 0 : count === 1;
}

/** An answer in one line. */
export const wordsOf = ({ picked, text }: Answer): string =>
	[...picked, ...(text === undefined ? [] : [text.trim()])].join(", ");

/** What the model reads: each question with its answer, the person's own words told apart from an option's. */
export const toldAnswers = (questions: readonly Question[], given: readonly Answer[]): string =>
	questions
		.map((question, index) => {
			const { picked, text } = given[index] ?? NOTHING;
			const own = text === undefined ? [] : [question.kind === "text" ? text : `In their own words: ${text}`];
			return `${index + 1}. ${question.question}\n${[...picked, ...own].map((line) => `   → ${line}`).join("\n")}`;
		})
		.join("\n");

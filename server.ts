// On the server: the questions' request type. The tool raises them, and Pi wakes its call when one is settled.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { Ask } from "./contract.ts";

export default defineFacet((_host, self) => {
	serveRequestTypes(self, [Ask]);
});

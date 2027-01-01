import { loadConfig, writeDiagrams } from "@lepid-labs/weft-core";
import { command } from "cleye";

export const diagramsCommand = command(
	{
		name: "diagrams",
		help: {
			description: "Write the generated diagrams that documents ask for with a weft comment",
		},
		parameters: ["[root-dir]"],
	},
	async (argv) => {
		const written = await writeDiagrams(await loadConfig(argv._.rootDir ?? process.cwd()));
		for (const file of written) console.log(`Wrote ${file}`);
		if (!written.length) console.log("Every saved diagram is up to date.");
	}
);

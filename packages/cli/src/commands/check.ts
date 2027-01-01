import { command } from "cleye";
import { exitCodeFor, formatReport, runValidation } from "../validation.js";

export const checkCommand = command(
	{
		name: "check",
		help: {
			description: "Validate the graph and exit non-zero if any rule reports an error",
		},
		parameters: ["[root-dir]"],
		flags: {
			since: {
				type: String,
				description:
					"Also report offers that other services call and whose text changed since this git ref",
			},
			json: {
				type: Boolean,
				description: "Emit the result as JSON",
				default: false,
			},
		},
	},
	async (argv) => {
		const result = await runValidation(argv._.rootDir ?? process.cwd(), undefined, {
			since: argv.flags.since,
		});
		console.log(formatReport(result, { json: argv.flags.json }));
		process.exitCode = exitCodeFor(result);
	}
);

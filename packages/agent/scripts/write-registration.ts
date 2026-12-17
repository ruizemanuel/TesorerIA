import { writeFileSync } from "node:fs";
import { registrationFile } from "../src/registration";

writeFileSync(new URL("../registration.json", import.meta.url), registrationFile());
console.log("Wrote registration.json");

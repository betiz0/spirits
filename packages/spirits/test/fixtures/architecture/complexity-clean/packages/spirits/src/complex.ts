export function describe(value: unknown): string {
	if (value === null) return "null";
	if (typeof value === "string") return "string";
	if (Array.isArray(value)) return "array";
	if (typeof value === "object") return "object";
	return "other";
}

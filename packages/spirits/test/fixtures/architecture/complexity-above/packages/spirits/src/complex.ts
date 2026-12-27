export function classify(value: unknown): string {
	if (value === null) return "null";
	if (typeof value === "string") {
		if (value.length === 0) return "empty";
		if (value.length > 100) return "long";
		return "string";
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			if (item === undefined) continue;
			if (typeof item === "number" && item > 0) return "positive-array";
			if (typeof item === "string" && item.length > 0) return "string-array";
		}
		return "array";
	}
	if (typeof value === "object") {
		for (const [key, entry] of Object.entries(value)) {
			if (key === "a" && entry) return "a";
			if (key === "b" && entry) return "b";
			if (key === "c" && entry) return "c";
			if (key === "d" && entry) return "d";
		}
		return "object";
	}
	return "other";
}

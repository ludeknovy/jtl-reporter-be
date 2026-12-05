exports.up = (pgm) => {
    pgm.dropColumn({ schema: "jtl", name: "scenario" }, "analysis_enabled", { ifExists: true })
}

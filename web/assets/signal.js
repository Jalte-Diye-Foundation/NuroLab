const wave = document.querySelector("#hero-wave");

if (wave) {
    const components = [[2, 0.10], [6, 0.15], [10, 0.40], [20, 0.25], [36, 0.10]];
    const points = [];
    for (let x = 0; x <= 400; x += 1) {
        const time = x / 200;
        const value = components.reduce(
            (sum, [frequency, power]) => sum + Math.sqrt(power) * Math.sin(2 * Math.PI * frequency * time),
            0,
        );
        points.push(`${x === 0 ? "M" : "L"}${x} ${(45 - value * 10).toFixed(1)}`);
    }
    wave.setAttribute("d", points.join(" "));
}

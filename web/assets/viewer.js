(() => {
    "use strict";

    const fileInput = document.querySelector("#recording-file");
    const chooseButton = document.querySelector("#choose-recording");
    const termsTrigger = document.querySelector(".terms-trigger");
    const sampleTerms = document.querySelector(".sample-terms");
    const viewer = document.querySelector("#recording-viewer");
    const rateInput = document.querySelector("#csv-rate");
    const status = document.querySelector("#viewer-status");
    const content = document.querySelector("#viewer-content");
    const metadata = document.querySelector("#viewer-meta");
    const warning = document.querySelector("#viewer-warning");
    const playButton = document.querySelector("#viewer-play");
    const positionInput = document.querySelector("#viewer-position");
    const positionLabel = document.querySelector("#viewer-position-label");
    const timeOutput = document.querySelector("#viewer-time");
    const windowOutput = document.querySelector("#viewer-window");
    const explanation = document.querySelector("#viewer-explanation");
    const channelContainer = document.querySelector("#viewer-channels");
    const viewerChannel = document.querySelector("#viewer-channel-select");
    const analysisChannel = document.querySelector("#analysis-channel");
    const analysisConfirm = document.querySelector("#analysis-confirm");
    const analysisButton = document.querySelector("#analysis-button");
    const analysisStatus = document.querySelector("#analysis-status");
    const analysisOutput = document.querySelector("#analysis-output");
    const analysisSummary = document.querySelector("#analysis-summary");
    const analysisBands = document.querySelector("#analysis-bands");
    const analysisPie = document.querySelector("#analysis-pie");
    const analysisFeatures = document.querySelector("#analysis-features");
    const intervalInputs = ["a-start", "a-end", "b-start", "b-end"]
        .map(id => document.querySelector(`#interval-${id}`));
    const selectionButtons = ["a", "b"].map(id => document.querySelector(`#select-interval-${id}`));
    const selectionStatus = document.querySelector("#selection-status");
    const compareButton = document.querySelector("#compare-button");
    const compareStatus = document.querySelector("#compare-status");
    const compareOutput = document.querySelector("#compare-output");
    const compareSummary = document.querySelector("#compare-summary");
    const compareBands = document.querySelector("#compare-bands");
    const compareFeatures = document.querySelector("#compare-features");
    const compareDifferenceScale = document.querySelector("#compare-difference-scale");
    const clusterDuration = document.querySelector("#cluster-duration");
    const clusterSlider = document.querySelector("#cluster-duration-slider");
    const clusterRangeInfo = document.querySelector("#cluster-range-info");
    const clusterButton = document.querySelector("#cluster-button");
    const clusterStatus = document.querySelector("#cluster-status");
    const clusterOutput = document.querySelector("#cluster-output");
    const clusterSummary = document.querySelector("#cluster-summary");
    const clusterBands = document.querySelector("#cluster-bands");
    const clusterDifferenceScale = document.querySelector("#cluster-difference-scale");
    const clusterIntervals = document.querySelector("#cluster-intervals");
    const clusterStrip = document.querySelector("#cluster-strip");
    const clusterStripEnd = document.querySelector("#cluster-strip-end");
    const maxValues = 16000000;
    const maxChannels = 64;
    const windowSeconds = 5;
    const frequencyBands = [
        ["Delta", 0.5, 4], ["Theta", 4, 8], ["Alpha", 8, 13],
        ["Beta", 13, 30], ["Gamma", 30, 45],
    ];
    let recording = null;
    let position = 0;
    let playing = false;
    let previousFrame = 0;
    let lastDraw = 0;
    let frameId = 0;
    let loadId = 0;
    let selectedFile = null;
    let analysisRun = 0;
    let comparisonRun = 0;
    let clusterRun = 0;
    let clusterTimer = 0;
    let selectionGroup = null;
    let selectionAnchor = null;
    let selectionOriginal = null;
    let selectionDrag = null;
    let selectionFrame = 0;
    let panDrag = null;

    function resetAnalysis() {
        analysisRun += 1;
        analysisButton.disabled = false;
        analysisOutput.hidden = true;
        analysisStatus.textContent = "";
        analysisStatus.classList.remove("error");
    }

    function resetComparison() {
        comparisonRun += 1;
        compareButton.disabled = false;
        compareOutput.hidden = true;
        compareStatus.textContent = "";
        compareStatus.classList.remove("error");
    }

    function resetClustering(keepTimer = false, keepOutput = false) {
        if (!keepTimer) {
            clearTimeout(clusterTimer);
            clusterTimer = 0;
        }
        clusterRun += 1;
        clusterButton.disabled = false;
        if (!keepOutput) clusterOutput.hidden = true;
        clusterStatus.textContent = "";
        clusterStatus.classList.remove("error");
    }

    function updateClusterSlider() {
        const channel = recording && analysisChannel.value !== ""
            ? recording.channels[Number(analysisChannel.value)] : null;
        if (!channel || !Number.isFinite(channel.rate) || channel.rate <= 90 || channel.rate > 4096) {
            clusterSlider.disabled = true;
            clusterRangeInfo.textContent = "Select a channel with a valid sampling rate to set the slider range.";
            return;
        }
        const requiredSize = Math.floor(channel.values.length / 1001) + 1;
        const min = requiredSize <= Math.ceil(channel.rate * 4) ? 4 : requiredSize / channel.rate;
        const max = Math.floor(channel.values.length / 4) / channel.rate;
        if (max < min) {
            clusterSlider.disabled = true;
            clusterRangeInfo.textContent = "At least four complete intervals of 4 seconds are required.";
            return;
        }
        clusterSlider.min = String(min);
        clusterSlider.max = String(max);
        clusterSlider.value = clusterDuration.value;
        clusterSlider.disabled = min === max;
        const duration = Number(clusterDuration.value);
        const outside = !clusterDuration.value || !Number.isFinite(duration) || duration < min || duration > max;
        clusterRangeInfo.textContent = `Slider range: approximately ${Number(min.toFixed(3))}–${Number(max.toFixed(3))} seconds.` +
            (outside ? " The exact duration is outside this range." : "");
    }

    function scheduleClustering() {
        resetClustering(true, true);
        clusterStatus.textContent = clusterOutput.hidden
            ? "Updating groups..." : "Updating groups... Previous results use the earlier duration.";
        if (!clusterTimer) {
            clusterTimer = setTimeout(() => {
                clusterTimer = 0;
                groupIntervals(true);
            }, 120);
        }
    }

    function fft(real, imaginary) {
        const n = real.length;
        for (let i = 1, j = 0; i < n; i += 1) {
            let bit = n >> 1;
            while (j & bit) { j ^= bit; bit >>= 1; }
            j ^= bit;
            if (i < j) {
                [real[i], real[j]] = [real[j], real[i]];
                [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
            }
        }
        for (let length = 2; length <= n; length *= 2) {
            const angle = -2 * Math.PI / length;
            const stepReal = Math.cos(angle);
            const stepImaginary = Math.sin(angle);
            for (let start = 0; start < n; start += length) {
                let factorReal = 1;
                let factorImaginary = 0;
                for (let i = 0; i < length / 2; i += 1) {
                    const even = start + i;
                    const odd = even + length / 2;
                    const oddReal = real[odd] * factorReal - imaginary[odd] * factorImaginary;
                    const oddImaginary = real[odd] * factorImaginary + imaginary[odd] * factorReal;
                    real[odd] = real[even] - oddReal;
                    imaginary[odd] = imaginary[even] - oddImaginary;
                    real[even] += oddReal;
                    imaginary[even] += oddImaginary;
                    const nextReal = factorReal * stepReal - factorImaginary * stepImaginary;
                    factorImaginary = factorReal * stepImaginary + factorImaginary * stepReal;
                    factorReal = nextReal;
                }
            }
        }
    }

    async function bandPower(channel, isCancelled) {
        const rate = channel.rate;
        if (!Number.isFinite(rate) || rate <= 90 || rate > 4096) {
            throw new Error("The channel sampling rate must be greater than 90 and at most 4096 Hz.");
        }
        if (channel.values.length < Math.ceil(rate * 4)) {
            throw new Error("At least four seconds of samples are required.");
        }
        const size = Math.round(rate * 4);
        const step = size - Math.floor(size / 2);
        let fftSize = 1;
        while (fftSize < size) fftSize *= 2;
        const real = new Float64Array(fftSize);
        const imaginary = new Float64Array(fftSize);
        const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
        const powers = frequencyBands.map(() => 0);
        let segments = 0;
        for (let start = 0; start + size <= channel.values.length; start += step) {
            const origin = channel.values[start];
            let mean = 0;
            for (let i = 0; i < size; i += 1) mean += channel.values[start + i] - origin;
            mean /= size;
            real.fill(0);
            imaginary.fill(0);
            for (let i = 0; i < size; i += 1) real[i] = (channel.values[start + i] - origin - mean) * window[i];
            fft(real, imaginary);
            for (let bin = 1; bin <= fftSize / 2; bin += 1) {
                const frequency = bin * rate / fftSize;
                if (frequency > 45) break;
                const index = frequencyBands.findIndex(([, low, high]) =>
                    frequency >= low && (high === 45 ? frequency <= high : frequency < high));
                if (index !== -1) powers[index] += real[bin] ** 2 + imaginary[bin] ** 2;
            }
            segments += 1;
            if (segments % 8 === 0) {
                await new Promise(resolve => setTimeout(resolve, 0));
                if (isCancelled()) return null;
            }
        }
        const total = powers.reduce((sum, power) => sum + power, 0);
        if (!Number.isFinite(total) || total <= 0) throw new Error("No usable power was found between 0.5 and 45 Hz.");
        const shares = powers.map(power => power / total);
        const tenths = shares.map(share => share * 1000);
        const rounded = tenths.map(Math.floor);
        const remaining = 1000 - rounded.reduce((sum, value) => sum + value, 0);
        const order = tenths.map((value, index) => ({ index, fraction: value - rounded[index] }))
            .sort((a, b) => b.fraction - a.fraction);
        for (let i = 0; i < remaining; i += 1) rounded[order[i].index] += 1;
        return { shares, rounded, segments, coveredSamples: (segments - 1) * step + size };
    }

    function derivedFeatures(shares) {
        const [delta, theta, alpha, beta, gamma] = shares;
        const ratio = (numerator, denominator) => {
            if (denominator === 0) return [null, true];
            const value = numerator / denominator;
            return [Number.isFinite(value) ? value : null, denominator < 0.001];
        };
        return [
            ["Engagement ratio (beta / (alpha + theta))", ...ratio(beta, alpha + theta)],
            ["Theta / beta", ...ratio(theta, beta)],
            ["Slow / fast ((delta + theta) / (alpha + beta + gamma))", ...ratio(delta + theta, alpha + beta + gamma)],
            ["Alpha / theta", ...ratio(alpha, theta)],
            ["Five-band entropy (nats)", -shares.reduce((sum, share) => sum + (share === 0 ? 0 : share * Math.log(share)), 0), false],
        ];
    }

    function clusterCompositions(shares) {
        const points = shares.map(bands => {
            const logs = bands.map(share => Math.log(share + 0.000001));
            const mean = logs.reduce((sum, value) => sum + value, 0) / logs.length;
            return logs.map(value => value - mean);
        });
        const distance = (a, b) => a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0);
        const farthest = point => points.reduce((best, candidate) =>
            distance(point, candidate) > distance(point, best) ? candidate : best, points[0]);
        const first = farthest(points[0]);
        const second = farthest(first);
        if (distance(first, second) < 1e-20) {
            throw new Error("The intervals have indistinguishable band compositions; two groups cannot be formed.");
        }
        let centroids = [first, second];
        let assignments = points.map(() => -1);
        for (let iteration = 0; iteration < 100; iteration += 1) {
            const next = points.map(point => distance(point, centroids[0]) <= distance(point, centroids[1]) ? 0 : 1);
            if (next.every((group, i) => group === assignments[i])) return next;
            const counts = [0, 0];
            const sums = [Array(5).fill(0), Array(5).fill(0)];
            points.forEach((point, i) => {
                const group = next[i];
                counts[group] += 1;
                point.forEach((value, band) => { sums[group][band] += value; });
            });
            if (counts.includes(0)) throw new Error("Two non-empty groups could not be formed.");
            centroids = sums.map((sum, group) => sum.map(value => value / counts[group]));
            assignments = next;
        }
        throw new Error("Grouping did not converge within 100 iterations.");
    }

    function formatFeature(value, signed = false, lowDenominator = false) {
        if (value === null || !Number.isFinite(value)) return "Unavailable";
        const magnitude = Math.abs(value);
        const text = magnitude !== 0 && (magnitude < 0.001 || magnitude >= 1000000)
            ? value.toExponential(3)
            : value.toFixed(3);
        return `${signed && value > 0 ? "+" : ""}${text}${lowDenominator ? " (low denominator)" : ""}`;
    }

    function appendVisualBar(cell, fraction, color) {
        const track = document.createElement("span");
        track.className = "visual-track";
        track.setAttribute("aria-hidden", "true");
        const fill = document.createElement("span");
        fill.className = `visual-fill ${color}`;
        fill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
        track.append(fill);
        cell.append(track);
    }

    function appendDifferenceBar(cell, difference, scale) {
        const track = document.createElement("span");
        track.className = "difference-track";
        track.setAttribute("aria-hidden", "true");
        if (difference !== 0) {
            const fill = document.createElement("span");
            fill.className = `difference-fill ${difference > 0 ? "difference-positive" : "difference-negative"}`;
            fill.style.width = `${Math.min(1, Math.abs(difference) / scale) * 50}%`;
            track.append(fill);
        }
        cell.append(track);
    }

    function showDifferenceScale(element, maximum) {
        element.textContent = maximum === 0
            ? "All displayed band differences are 0.0 percentage points."
            : `Band difference scale for this table: ±${(maximum / 10).toFixed(1)} percentage points (largest displayed change).`;
    }

    function renderFeatures(body, results) {
        const values = results.map(result => derivedFeatures(result.shares));
        body.replaceChildren();
        values[0].forEach(([name, value, lowDenominator], index) => {
            const row = document.createElement("tr");
            const label = document.createElement("th");
            label.scope = "row";
            label.textContent = name;
            row.append(label);
            const comparable = values.length === 2 && values.every(features =>
                Number.isFinite(features[index][1]) && features[index][1] >= 0);
            const maximum = comparable ? Math.max(...values.map(features => features[index][1])) : 0;
            values.forEach((features, group) => {
                const cell = document.createElement("td");
                cell.textContent = formatFeature(features[index][1], false, features[index][2]);
                if (comparable) {
                    appendVisualBar(cell, maximum === 0 ? 0 : features[index][1] / maximum, group === 0 ? "visual-a" : "visual-b");
                } else if (values.length === 1 && index === 4 && Number.isFinite(value)) {
                    appendVisualBar(cell, value / Math.log(5), "entropy-fill");
                }
                row.append(cell);
            });
            if (values.length === 2) {
                const other = values[1][index][1];
                const difference = value === null || other === null ? null : other - value;
                const change = document.createElement("td");
                change.textContent = formatFeature(difference, true, lowDenominator || values[1][index][2]);
                if (comparable && Number.isFinite(difference)) appendDifferenceBar(change, difference, maximum);
                row.append(change);
            }
            body.append(row);
        });
    }

    function number(value, description) {
        if (typeof value !== "string" || value.trim() === "" || !Number.isFinite(Number(value))) {
            throw new Error(`Invalid ${description}.`);
        }
        return Number(value);
    }

    function parseCsv(text, enteredRate) {
        const channels = [];
        let timeIndex = -1;
        let firstTime;
        let previousTime;
        let interval;
        let timeUniform = true;
        let count = 0;
        let rowNumber = 0;
        let repeatedHeaders = 0;
        let headers = [];
        let canRepeatHeader = false;
        let columnCount = 0;
        let headerWidth = 0;
        let row = [];
        let field = "";
        let quoted = false;
        let closedQuote = false;

        function consumeRow() {
            if (row.length === 1 && row[0].trim() === "") return;
            rowNumber += 1;
            if (!columnCount) {
                headerWidth = row.length;
                while (row.length && !row[row.length - 1].trim()) row.pop();
                columnCount = row.length;
                if (!columnCount) throw new Error("CSV headers cannot be empty.");
                headers = row.map(value => value.trim());
                canRepeatHeader = headers.some(value => value !== "" && !Number.isFinite(Number(value)));
                row.forEach((value, index) => {
                    const label = value.trim();
                    if (!label) throw new Error("CSV headers cannot be empty.");
                    if (/^(time|time_s|seconds)$/i.test(label)) {
                        if (timeIndex !== -1) throw new Error("CSV must have at most one time column.");
                        timeIndex = index;
                    } else {
                        channels.push({ label, unit: "units as recorded", values: [] });
                    }
                });
                if (!channels.length || channels.length > maxChannels) {
                    throw new Error(`CSV must have between 1 and ${maxChannels} signal channels.`);
                }
                return;
            }
            if (row.length > columnCount && row.length <= headerWidth && row.slice(columnCount).every(value => !value.trim())) {
                row.length = columnCount;
            }
            if (row.length !== columnCount) throw new Error(`CSV row ${rowNumber} has the wrong number of columns.`);
            if (canRepeatHeader && row.every((value, index) => value.trim() === headers[index])) {
                repeatedHeaders += 1;
                return;
            }
            if ((count + 1) * channels.length > maxValues) throw new Error("The recording contains too many samples.");
            let channelIndex = 0;
            row.forEach((value, index) => {
                const sample = number(value, `number in CSV row ${rowNumber}`);
                if (index === timeIndex) {
                    if (count === 0) firstTime = sample;
                    if (count === 1) {
                        interval = sample - firstTime;
                        if (interval <= 0) timeUniform = false;
                    }
                    if (count > 0 && sample <= previousTime) timeUniform = false;
                    if (count > 1 && Math.abs(sample - (firstTime + count * interval)) > Math.max(Math.abs(interval) * 0.01, 1e-8)) timeUniform = false;
                    previousTime = sample;
                } else {
                    channels[channelIndex++].values.push(sample);
                }
            });
            count += 1;
        }

        text = text.replace(/^\uFEFF/, "");
        for (let i = 0; i <= text.length; i += 1) {
            const char = text[i];
            if (quoted) {
                if (char === '"') {
                    if (text[i + 1] === '"') { field += '"'; i += 1; }
                    else { quoted = false; closedQuote = true; }
                } else if (char === undefined) {
                    throw new Error("CSV contains an unclosed quoted field.");
                } else {
                    field += char;
                }
            } else if (char === "," || char === "\n" || char === "\r" || char === undefined) {
                row.push(field);
                field = "";
                closedQuote = false;
                if (char !== ",") {
                    consumeRow();
                    row = [];
                    if (char === "\r" && text[i + 1] === "\n") i += 1;
                }
            } else if (char === '"' && field === "" && !closedQuote) {
                quoted = true;
            } else {
                if (closedQuote || char === '"') throw new Error("CSV contains an invalid quoted field.");
                field += char;
            }
        }
        if (!columnCount || count < 2) throw new Error("CSV needs a header and at least two samples.");
        const ignoredTimestamps = timeIndex !== -1 && !timeUniform;
        const useTimestamps = timeIndex !== -1 && !ignoredTimestamps;
        const sampleOnly = !useTimestamps && enteredRate.trim() === "";
        const rate = sampleOnly ? 1 : useTimestamps ? 1 / interval : number(enteredRate, "CSV sampling rate");
        if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) throw new Error("CSV sampling rate must be greater than 0 and at most 100000 Hz.");
        channels.forEach(channel => {
            channel.values = Float64Array.from(channel.values);
            channel.rate = rate;
        });
        return { channels, duration: count / rate, sampleOnly, repeatedHeaders, ignoredTimestamps };
    }

    function parseEdf(buffer, extension) {
        const bytes = new Uint8Array(buffer);
        const view = new DataView(buffer);
        const decoder = new TextDecoder("latin1");
        if (bytes.length < 256) throw new Error("The recording header is incomplete.");
        const field = (start, length) => decoder.decode(bytes.subarray(start, start + length)).trim();
        const isBdf = bytes[0] === 255 && field(1, 7) === "BIOSEMI";
        if ((extension === "bdf" && !isBdf) || (extension === "edf" && (isBdf || field(0, 8) !== "0"))) {
            throw new Error("The file does not have a supported EDF/BDF header.");
        }
        const headerBytes = number(field(184, 8), "header size");
        const reserved = field(192, 44);
        if (/^(EDF|BDF)\+D/i.test(reserved)) throw new Error("Discontinuous EDF+/BDF+ recordings are not supported.");
        let records = number(field(236, 8), "record count");
        const recordDuration = number(field(244, 8), "record duration");
        const count = number(field(252, 4), "channel count");
        if (!Number.isInteger(count) || count < 1 || count > maxChannels || headerBytes !== 256 + count * 256 || headerBytes > bytes.length || recordDuration <= 0) {
            throw new Error(`Invalid header or more than ${maxChannels} channels.`);
        }
        let offset = 256;
        function fields(width) {
            const values = Array.from({ length: count }, (_, index) => field(offset + index * width, width));
            offset += count * width;
            return values;
        }
        const labels = fields(16);
        fields(80);
        const units = fields(8);
        const physicalMin = fields(8);
        const physicalMax = fields(8);
        const digitalMin = fields(8);
        const digitalMax = fields(8);
        fields(80);
        const sampleCounts = fields(8).map(value => number(value, "samples per record"));
        fields(32);
        if (sampleCounts.some(value => !Number.isInteger(value) || value < 1)) throw new Error("Invalid samples per record.");
        const bytesPerSample = isBdf ? 3 : 2;
        const recordBytes = sampleCounts.reduce((sum, value) => sum + value, 0) * bytesPerSample;
        if (!Number.isSafeInteger(recordBytes) || recordBytes <= 0) throw new Error("Invalid record size.");
        if (records === -1) records = (bytes.length - headerBytes) / recordBytes;
        if (!Number.isSafeInteger(records) || records < 1 || headerBytes + records * recordBytes !== bytes.length) {
            throw new Error("The recording is incomplete or has an invalid record count.");
        }
        if (sampleCounts.reduce((sum, value) => sum + value * records, 0) > maxValues) {
            throw new Error("The recording contains too many samples.");
        }
        const channels = labels.map((label, index) => {
            if (/^(EDF|BDF) Annotations$/i.test(label)) return null;
            const pmin = number(physicalMin[index], "physical minimum");
            const pmax = number(physicalMax[index], "physical maximum");
            const dmin = number(digitalMin[index], "digital minimum");
            const dmax = number(digitalMax[index], "digital maximum");
            if (pmax <= pmin || dmax <= dmin || !Number.isFinite(pmax - pmin) || !Number.isFinite(dmax - dmin)) {
                throw new Error(`Invalid calibration for channel ${label || index + 1}.`);
            }
            const rate = sampleCounts[index] / recordDuration;
            if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) throw new Error(`Invalid sampling rate for channel ${label || index + 1}.`);
            return {
                label: label || `Channel ${index + 1}`,
                unit: units[index] || "units as recorded",
                rate,
                values: new Float64Array(sampleCounts[index] * records),
                scale: (pmax - pmin) / (dmax - dmin),
                pmin, dmin,
            };
        });
        if (!channels.some(Boolean)) throw new Error("The recording has no signal channels.");
        offset = headerBytes;
        for (let record = 0; record < records; record += 1) {
            channels.forEach((channel, index) => {
                for (let sample = 0; sample < sampleCounts[index]; sample += 1) {
                    if (channel) {
                        let digital;
                        if (isBdf) {
                            digital = bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
                            if (digital & 0x800000) digital -= 0x1000000;
                        } else {
                            digital = view.getInt16(offset, true);
                        }
                        const value = channel.pmin + (digital - channel.dmin) * channel.scale;
                        if (!Number.isFinite(value)) throw new Error(`Invalid sample in channel ${channel.label}.`);
                        channel.values[record * sampleCounts[index] + sample] = value;
                    }
                    offset += bytesPerSample;
                }
            });
        }
        return { channels: channels.filter(Boolean), duration: records * recordDuration };
    }

    function formatTime(seconds) {
        const minutes = Math.floor(seconds / 60);
        return `${minutes}:${(seconds - minutes * 60).toFixed(1).padStart(4, "0")}`;
    }

    function visibleWindow(channel) {
        const size = recording.sampleOnly ? 256 : windowSeconds;
        const desired = channel && channel.windowStart !== null ? channel.windowStart : position - size / 2;
        const start = Math.min(Math.max(0, desired), Math.max(0, recording.duration - size));
        return { start, end: Math.min(recording.duration, start + size) };
    }

    function cancelPan() {
        if (panDrag) panDrag.channel.canvas.classList.remove("panning");
        panDrag = null;
    }

    function alignChannels() {
        cancelPan();
        recording.channels.forEach(channel => { channel.windowStart = null; });
    }

    function setSelectionGroup(group) {
        cancelPan();
        if (selectionGroup !== null && selectionAnchor !== null) {
            intervalInputs[selectionGroup * 2].value = selectionOriginal[0];
            intervalInputs[selectionGroup * 2 + 1].value = selectionOriginal[1];
        }
        selectionGroup = group;
        selectionAnchor = null;
        selectionDrag = null;
        selectionOriginal = group === null ? null : intervalInputs.slice(group * 2, group * 2 + 2).map(input => input.value);
        selectionButtons.forEach((button, index) => button.setAttribute("aria-pressed", String(group === index)));
        channelContainer.querySelectorAll("canvas").forEach(canvas => canvas.classList.toggle("selecting", group !== null));
    }

    function selectionTime(canvas, clientX, bounds) {
        const rect = canvas.getBoundingClientRect();
        const fraction = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        return Math.floor((bounds.start + fraction * (bounds.end - bounds.start)) * 1000000) / 1000000;
    }

    function drawSelection(ctx, width, height, start, end) {
        const span = end - start;
        const colors = [["rgba(0, 100, 170, 0.18)", "#0064aa"], ["rgba(200, 105, 0, 0.18)", "#a04d00"]];
        for (let group = 0; group < 2; group += 1) {
            const fields = intervalInputs.slice(group * 2, group * 2 + 2);
            let first = fields[0].value === "" ? null : Number(fields[0].value);
            let last = fields[1].value === "" ? null : Number(fields[1].value);
            if (group === selectionGroup && selectionDrag && selectionDrag.moved) {
                first = Math.min(selectionDrag.start, selectionDrag.current);
                last = Math.max(selectionDrag.start, selectionDrag.current);
            } else if (group === selectionGroup && selectionAnchor !== null) {
                first = selectionAnchor;
                last = null;
            }
            if (!Number.isFinite(first) || first === null) continue;
            const x1 = (first - start) / span * width;
            if (Number.isFinite(last) && last !== null && last > first && last >= start && first <= end) {
                const left = Math.max(0, x1);
                const right = Math.min(width, (last - start) / span * width);
                ctx.fillStyle = colors[group][0];
                ctx.fillRect(left, 0, right - left, height);
            }
            if (x1 >= 0 && x1 <= width) {
                ctx.strokeStyle = colors[group][1];
                ctx.beginPath();
                ctx.moveTo(x1, 0);
                ctx.lineTo(x1, height);
                ctx.stroke();
            }
            if (first <= end && (last === null ? first >= start : last >= start)) {
                ctx.fillStyle = colors[group][1];
                ctx.font = "bold 11px sans-serif";
                ctx.fillText(group === 0 ? "A" : "B", Math.max(2, Math.min(width - 12, x1 + 3)), group === 0 ? 12 : 25);
            }
        }
    }

    function draw() {
        if (!recording) return;
        const linkedWindow = visibleWindow();
        const positionText = recording.sampleOnly
            ? `Sample ${Math.floor(position) + 1} of ${recording.duration}`
            : `${formatTime(position)} / ${formatTime(recording.duration)}`;
        timeOutput.textContent = positionText;
        windowOutput.textContent = recording.sampleOnly
            ? `Linked window: samples ${Math.floor(linkedWindow.start) + 1}–${Math.ceil(linkedWindow.end)}`
            : `Linked window: ${formatTime(linkedWindow.start)} to ${formatTime(linkedWindow.end)}`;
        positionInput.value = String(position);
        positionInput.setAttribute("aria-valuetext", positionText);
        recording.channels.forEach(channel => {
            if (channel.row.hidden) return;
            const { start, end } = visibleWindow(channel);
            const span = end - start;
            channel.windowLabel.textContent = recording.sampleOnly
                ? `Visible: samples ${Math.floor(start) + 1}–${Math.ceil(end)}`
                : `Visible: ${formatTime(start)} to ${formatTime(end)}`;
            const canvas = channel.canvas;
            const width = Math.max(1, Math.round(canvas.clientWidth));
            const height = 85;
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const pixelWidth = Math.round(width * ratio);
            const pixelHeight = Math.round(height * ratio);
            if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
                canvas.width = pixelWidth;
                canvas.height = pixelHeight;
            }
            const ctx = canvas.getContext("2d");
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clearRect(0, 0, width, height);
            drawSelection(ctx, width, height, start, end);
            const first = Math.max(0, Math.floor(start * channel.rate));
            const last = Math.min(channel.values.length, Math.ceil(end * channel.rate));
            let min = Infinity;
            let max = -Infinity;
            for (let i = first; i < last; i += 1) {
                min = Math.min(min, channel.values[i]);
                max = Math.max(max, channel.values[i]);
            }
            if (!Number.isFinite(min) || !Number.isFinite(max)) return;
            channel.scaleLabel.textContent = `${Number(min.toPrecision(8))} to ${Number(max.toPrecision(8))} ${channel.unit}`;
            const range = max - min || 1;
            ctx.strokeStyle = "#dce5ec";
            ctx.beginPath();
            ctx.moveTo(0, height / 2);
            ctx.lineTo(width, height / 2);
            ctx.stroke();
            ctx.strokeStyle = "#004f8f";
            ctx.lineWidth = 1;
            ctx.beginPath();
            let started = false;
            const y = value => height / 2 - (value - (max + min) / 2) / range * (height - 12);
            for (let x = 0; x < width; x += 1) {
                const from = Math.max(first, Math.floor((start + span * x / width) * channel.rate));
                const to = Math.min(last, Math.max(from + 1, Math.ceil((start + span * (x + 1) / width) * channel.rate)));
                if (from >= last) continue;
                let low = Infinity;
                let high = -Infinity;
                for (let i = from; i < to; i += 1) {
                    low = Math.min(low, channel.values[i]);
                    high = Math.max(high, channel.values[i]);
                }
                if (!started) {
                    ctx.moveTo(x, y(channel.values[from]));
                    started = true;
                } else {
                    ctx.lineTo(x, y(channel.values[from]));
                }
                ctx.lineTo(x, y(high));
                ctx.lineTo(x, y(low));
                ctx.lineTo(x, y(channel.values[to - 1]));
            }
            ctx.stroke();
            ctx.strokeStyle = "#c94588";
            ctx.beginPath();
            const cursor = (position - start) / span * width;
            ctx.moveTo(cursor, 0);
            ctx.lineTo(cursor, height);
            ctx.stroke();
        });
    }

    function pause() {
        playing = false;
        previousFrame = 0;
        cancelAnimationFrame(frameId);
        playButton.textContent = "Play";
    }

    function frame(timestamp) {
        if (!playing || !recording) return;
        if (previousFrame) position = Math.min(recording.duration, position + (timestamp - previousFrame) / 1000);
        previousFrame = timestamp;
        if (timestamp - lastDraw >= 50 || position >= recording.duration) {
            draw();
            lastDraw = timestamp;
        }
        if (position >= recording.duration) pause();
        else frameId = requestAnimationFrame(frame);
    }

    async function loadRecording(file, preserveVisibleChannel = false) {
        const previousChannel = preserveVisibleChannel ? viewerChannel.value : "0";
        const currentLoad = ++loadId;
        pause();
        resetAnalysis();
        resetComparison();
        resetClustering();
        setSelectionGroup(null);
        selectionStatus.textContent = "";
        intervalInputs.forEach(input => { input.value = ""; });
        analysisConfirm.checked = false;
        analysisChannel.replaceChildren(new Option("Select a channel", ""));
        viewerChannel.replaceChildren();
        recording = null;
        updateClusterSlider();
        content.hidden = true;
        channelContainer.replaceChildren();
        status.classList.remove("error");
        status.textContent = "Reading recording locally...";
        try {
            const extension = file.name.split(".").pop().toLowerCase();
            if (!["csv", "edf", "bdf"].includes(extension)) throw new Error("Choose an EDF, BDF, or CSV file.");
            if (file.size > (extension === "csv" ? 20 : 128) * 1024 * 1024) throw new Error("The file exceeds the supported size limit.");
            const rate = rateInput.value;
            const data = extension === "csv" ? await file.text() : await file.arrayBuffer();
            if (currentLoad !== loadId) return;
            const parsed = extension === "csv" ? parseCsv(data, rate) : parseEdf(data, extension);
            if (!Number.isFinite(parsed.duration) || parsed.duration <= 0) throw new Error("The recording has an invalid duration.");
            recording = parsed;
            position = 0;
            playButton.disabled = Boolean(recording.sampleOnly);
            positionInput.step = recording.sampleOnly ? "1" : "any";
            positionInput.max = String(recording.sampleOnly ? recording.duration - 1 : recording.duration);
            positionLabel.textContent = recording.sampleOnly ? "Sample" : "Position";
            metadata.textContent = recording.sampleOnly
                ? `${file.name} · ${recording.channels.length} channels · ${recording.duration} samples · sampling rate unknown`
                : `${file.name} · ${recording.channels.length} channels · ${formatTime(recording.duration)} duration`;
            const warnings = [];
            if (recording.repeatedHeaders) warnings.push(`Skipped ${recording.repeatedHeaders} repeated header row(s).`);
            if (recording.ignoredTimestamps) {
                warnings.push("CSV timestamps are irregular or not increasing and were not used. Original data row order is preserved.");
                if (!recording.sampleOnly) warnings.push(`Timed playback uses the entered ${Number(recording.channels[0].rate.toPrecision(6))} Hz; confirm it applies to this file.`);
            }
            warning.textContent = warnings.join(" ");
            warning.hidden = warnings.length === 0;
            explanation.textContent = recording.sampleOnly
                ? "Browse by sample number. Enter the sampling rate to enable timed playback. Values may be raw signals or derived features; the file determines their meaning."
                : "Recorded playback at 1× speed. Each channel is automatically scaled to the visible window; values and units are shown beside each trace. Not for diagnosis.";
            recording.channels.forEach((channel, index) => {
                const option = new Option(channel.label, String(index));
                analysisChannel.add(option);
                viewerChannel.add(new Option(channel.label, String(index)));
                const row = document.createElement("div");
                row.className = "viewer-channel";
                channel.row = row;
                channel.windowStart = null;
                const info = document.createElement("div");
                info.className = "viewer-channel-info";
                const label = document.createElement("strong");
                label.textContent = channel.label;
                const rateLabel = document.createElement("div");
                rateLabel.textContent = recording.sampleOnly ? "Sample order" : `${Number(channel.rate.toPrecision(6))} Hz`;
                channel.scaleLabel = document.createElement("div");
                channel.windowLabel = document.createElement("div");
                channel.canvas = document.createElement("canvas");
                channel.canvas.setAttribute("aria-label", `${channel.label} recorded signal`);
                channel.canvas.addEventListener("pointerdown", event => {
                    if (!event.isPrimary || event.button !== 0) return;
                    if (selectionGroup === null) {
                        const bounds = visibleWindow(channel);
                        panDrag = { channel, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
                            start: bounds.start, span: bounds.end - bounds.start, width: channel.canvas.getBoundingClientRect().width, moved: false };
                        if (event.pointerType === "mouse") event.preventDefault();
                        channel.canvas.setPointerCapture(event.pointerId);
                        return;
                    }
                    event.preventDefault();
                    pause();
                    const bounds = visibleWindow(channel);
                    const time = selectionTime(channel.canvas, event.clientX, bounds);
                    selectionDrag = { pointerId: event.pointerId, bounds, start: time, current: time, x: event.clientX, moved: false };
                    channel.canvas.setPointerCapture(event.pointerId);
                });
                channel.canvas.addEventListener("pointermove", event => {
                    if (panDrag && panDrag.channel === channel && panDrag.pointerId === event.pointerId) {
                        const dx = event.clientX - panDrag.x;
                        const dy = event.clientY - panDrag.y;
                        if (!panDrag.moved && (Math.abs(dx) < 4 || (event.pointerType === "touch" && Math.abs(dy) >= Math.abs(dx)))) return;
                        if (!panDrag.moved) {
                            pause();
                            panDrag.moved = true;
                            channel.canvas.classList.add("panning");
                        }
                        channel.windowStart = Math.max(0, Math.min(recording.duration - panDrag.span,
                            panDrag.start - dx / panDrag.width * panDrag.span));
                        draw();
                        return;
                    }
                    if (!selectionDrag || selectionDrag.pointerId !== event.pointerId) return;
                    selectionDrag.current = selectionTime(channel.canvas, event.clientX, selectionDrag.bounds);
                    if (Math.abs(event.clientX - selectionDrag.x) >= 4) selectionDrag.moved = true;
                    if (!selectionFrame) selectionFrame = requestAnimationFrame(() => { selectionFrame = 0; draw(); });
                });
                channel.canvas.addEventListener("pointerup", event => {
                    if (panDrag && panDrag.channel === channel && panDrag.pointerId === event.pointerId) {
                        cancelPan();
                        return;
                    }
                    if (!selectionDrag || selectionDrag.pointerId !== event.pointerId) return;
                    const drag = selectionDrag;
                    selectionDrag = null;
                    const time = selectionTime(channel.canvas, event.clientX, drag.bounds);
                    const group = selectionGroup;
                    if (!drag.moved && selectionAnchor === null) {
                        selectionAnchor = time;
                        intervalInputs[group * 2].value = String(time);
                        intervalInputs[group * 2 + 1].value = "";
                        resetComparison();
                        selectionStatus.textContent = `Interval ${group === 0 ? "A" : "B"} first endpoint: ${time} s. Click the second endpoint; use the position slider to move to another window if needed.`;
                    } else {
                        const first = drag.moved ? drag.start : selectionAnchor;
                        const start = Math.min(first, time);
                        const end = Math.max(first, time);
                        if (start === end) {
                            selectionAnchor = start;
                            intervalInputs[group * 2].value = String(start);
                            intervalInputs[group * 2 + 1].value = "";
                            resetComparison();
                            selectionStatus.textContent = "Choose a different second endpoint.";
                        } else {
                            intervalInputs[group * 2].value = String(start);
                            intervalInputs[group * 2 + 1].value = String(end);
                            resetComparison();
                            selectionAnchor = null;
                            setSelectionGroup(null);
                            selectionStatus.textContent = `Interval ${group === 0 ? "A" : "B"} selected: ${start}–${end} s. Each interval must contain at least four seconds for comparison.`;
                        }
                    }
                    draw();
                });
                const cancelDrag = event => {
                    if (panDrag && panDrag.channel === channel && panDrag.pointerId === event.pointerId) {
                        cancelPan();
                        return;
                    }
                    if (!selectionDrag || selectionDrag.pointerId !== event.pointerId) return;
                    selectionDrag = null;
                    selectionStatus.textContent = "Drag canceled. Click two endpoints or drag again.";
                    draw();
                };
                channel.canvas.addEventListener("pointercancel", cancelDrag);
                channel.canvas.addEventListener("lostpointercapture", cancelDrag);
                info.append(label, rateLabel, channel.scaleLabel, channel.windowLabel);
                row.append(info, channel.canvas);
                channelContainer.append(row);
            });
            viewerChannel.add(new Option("All channels", "all"));
            viewerChannel.value = [...viewerChannel.options].some(option => option.value === previousChannel) ? previousChannel : "0";
            recording.channels.forEach((channel, index) => {
                channel.row.hidden = viewerChannel.value !== "all" && viewerChannel.value !== String(index);
            });
            content.hidden = false;
            status.textContent = recording.sampleOnly
                ? "Recording ready. Browse samples or enter the sampling rate for timed playback."
                : "Recording ready. Press Play to scroll through the timeline.";
            draw();
        } catch (error) {
            if (currentLoad !== loadId) return;
            recording = null;
            content.hidden = true;
            status.classList.add("error");
            status.textContent = `Unable to open recording: ${error.message}`;
        }
    }

    chooseButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("click", () => { fileInput.value = ""; });
    fileInput.addEventListener("change", () => {
        if (!fileInput.files.length) return;
        selectedFile = fileInput.files[0];
        viewer.hidden = false;
        viewer.scrollIntoView({ block: "start" });
        loadRecording(selectedFile);
    });
    termsTrigger.addEventListener("click", () => {
        const open = termsTrigger.getAttribute("aria-expanded") !== "true";
        termsTrigger.setAttribute("aria-expanded", String(open));
        sampleTerms.classList.toggle("terms-dismissed", !open);
    });
    document.addEventListener("click", event => {
        if (!sampleTerms.contains(event.target)) termsTrigger.setAttribute("aria-expanded", "false");
    });
    termsTrigger.addEventListener("focus", () => sampleTerms.classList.remove("terms-dismissed"));
    sampleTerms.addEventListener("pointerleave", () => {
        if (!sampleTerms.contains(document.activeElement)) sampleTerms.classList.remove("terms-dismissed");
    });
    termsTrigger.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            termsTrigger.setAttribute("aria-expanded", "false");
            sampleTerms.classList.add("terms-dismissed");
        }
    });
    rateInput.addEventListener("change", () => {
        if (selectedFile && selectedFile.name.toLowerCase().endsWith(".csv")) loadRecording(selectedFile, true);
    });

    viewerChannel.addEventListener("change", () => {
        if (!recording) return;
        cancelPan();
        if (selectionDrag) {
            selectionDrag = null;
            selectionStatus.textContent = "Drag canceled. Click two endpoints or drag again.";
        }
        recording.channels.forEach((channel, index) => {
            channel.row.hidden = viewerChannel.value !== "all" && viewerChannel.value !== String(index);
        });
        draw();
    });
    analysisChannel.addEventListener("change", () => {
        resetAnalysis();
        resetComparison();
        resetClustering();
        analysisConfirm.checked = false;
        updateClusterSlider();
    });
    analysisConfirm.addEventListener("change", () => {
        resetAnalysis();
        resetComparison();
        resetClustering();
    });
    clusterDuration.addEventListener("input", () => {
        updateClusterSlider();
        scheduleClustering();
    });
    clusterSlider.addEventListener("input", () => {
        const duration = Math.max(Number(clusterSlider.min), Math.min(Number(clusterSlider.max),
            Number(Number(clusterSlider.value).toFixed(3))));
        clusterDuration.value = String(duration);
        updateClusterSlider();
        scheduleClustering();
    });
    intervalInputs.forEach(input => input.addEventListener("input", () => {
        resetComparison();
        if (selectionGroup !== null) {
            const value = input.value;
            setSelectionGroup(null);
            input.value = value;
            selectionStatus.textContent = "Graph selection canceled; times can be entered manually.";
        }
        draw();
    }));
    selectionButtons.forEach((button, group) => button.addEventListener("click", () => {
        if (!recording || recording.sampleOnly) {
            selectionStatus.textContent = "Enter a known sampling rate before selecting times on a graph.";
        } else if (selectionGroup === group) {
            setSelectionGroup(null);
            selectionStatus.textContent = "Graph selection canceled.";
        } else {
            setSelectionGroup(group);
            selectionStatus.textContent = `Selecting interval ${group === 0 ? "A" : "B"}. Click two endpoints or drag on any trace.`;
        }
        draw();
        selectionStatus.scrollIntoView({ block: "start" });
    }));
    analysisButton.addEventListener("click", async () => {
        resetAnalysis();
        const run = analysisRun;
        try {
            if (!recording || recording.sampleOnly) throw new Error("Enter a known sampling rate before analyzing this recording.");
            if (analysisChannel.value === "") throw new Error("Select a raw EEG channel or sample channel to analyze.");
            if (!analysisConfirm.checked) throw new Error("Confirm the selected channel contains uniformly sampled raw EEG or the synthetic tutorial sample and the rate is correct.");
            const channel = recording.channels[Number(analysisChannel.value)];
            if (!channel) throw new Error("Select a valid EEG channel.");
            analysisButton.disabled = true;
            analysisStatus.textContent = "Analyzing locally...";
            const result = await bandPower(channel, () => run !== analysisRun);
            if (run !== analysisRun || !result) return;
            analysisBands.replaceChildren();
            let cumulative = 0;
            const slices = [];
            const descriptions = [];
            frequencyBands.forEach(([name], index) => {
                const band = document.createElement("div");
                band.className = "band";
                const label = document.createElement("span");
                label.textContent = name;
                const track = document.createElement("span");
                track.className = "track";
                const fill = document.createElement("span");
                fill.className = `fill ${name.toLowerCase()}`;
                const percentage = result.rounded[index] / 10;
                const start = cumulative;
                cumulative += result.rounded[index];
                slices.push(`var(--band-${name.toLowerCase()}) ${start / 10}% ${cumulative / 10}%`);
                descriptions.push(`${name} ${percentage.toFixed(1)}%`);
                fill.style.width = `${percentage}%`;
                track.append(fill);
                const value = document.createElement("span");
                value.textContent = `${percentage.toFixed(1)}%`;
                band.append(label, track, value);
                analysisBands.append(band);
            });
            analysisPie.style.backgroundImage = `conic-gradient(${slices.join(", ")})`;
            analysisPie.setAttribute("aria-label", `Relative band power: ${descriptions.join(", ")}.`);
            renderFeatures(analysisFeatures, [result]);
            analysisSummary.textContent = `${channel.label} · ${Number(channel.rate.toPrecision(6))} Hz · Welch: ${result.segments} overlapping four-second windows · analyzed ${formatTime(result.coveredSamples / channel.rate)} of ${formatTime(channel.values.length / channel.rate)} (complete windows only)`;
            analysisOutput.hidden = false;
            analysisStatus.textContent = "Analysis complete.";
        } catch (error) {
            if (run !== analysisRun) return;
            analysisStatus.classList.add("error");
            analysisStatus.textContent = `Unable to analyze: ${error.message}`;
        } finally {
            if (run === analysisRun) analysisButton.disabled = false;
        }
    });

    compareButton.addEventListener("click", async () => {
        resetComparison();
        const run = comparisonRun;
        try {
            if (selectionGroup !== null) throw new Error("Finish or cancel graph selection before comparing intervals.");
            if (!recording || recording.sampleOnly) throw new Error("Enter a known sampling rate before comparing intervals.");
            if (analysisChannel.value === "") throw new Error("Select a raw EEG channel or sample channel to compare.");
            if (!analysisConfirm.checked) throw new Error("Confirm the selected channel contains uniformly sampled raw EEG or the synthetic tutorial sample and the rate is correct.");
            const channel = recording.channels[Number(analysisChannel.value)];
            if (!channel) throw new Error("Select a valid EEG channel.");
            if (!Number.isFinite(channel.rate) || channel.rate <= 90 || channel.rate > 4096) {
                throw new Error("The channel sampling rate must be greater than 90 and at most 4096 Hz.");
            }
            const times = intervalInputs.map((input, index) => number(input.value, `interval ${index < 2 ? "A" : "B"} ${index % 2 ? "end" : "start"} time`));
            const duration = channel.values.length / channel.rate;
            const intervals = [0, 2].map((index) => {
                const start = times[index];
                const end = times[index + 1];
                const name = index === 0 ? "A" : "B";
                if (start < 0 || end <= start || end > duration) {
                    throw new Error(`Interval ${name} must start at or after 0 and end after its start, within ${Number(duration.toFixed(6))} seconds.`);
                }
                const first = Math.round(start * channel.rate);
                const last = Math.round(end * channel.rate);
                if (last - first < Math.ceil(channel.rate * 4)) {
                    throw new Error(`Interval ${name} must contain at least four seconds of samples after rounding.`);
                }
                return { first, values: channel.values.subarray(first, last) };
            });
            compareButton.disabled = true;
            compareStatus.textContent = "Comparing locally...";
            const results = [];
            for (const interval of intervals) {
                const result = await bandPower({ rate: channel.rate, values: interval.values }, () => run !== comparisonRun);
                if (run !== comparisonRun || !result) return;
                results.push(result);
            }
            const differences = frequencyBands.map((_, index) => results[1].rounded[index] - results[0].rounded[index]);
            const differenceScale = Math.max(...differences.map(Math.abs));
            showDifferenceScale(compareDifferenceScale, differenceScale);
            compareBands.replaceChildren();
            frequencyBands.forEach(([name], index) => {
                const row = document.createElement("tr");
                const label = document.createElement("th");
                label.scope = "row";
                label.textContent = name;
                const first = document.createElement("td");
                first.textContent = `${(results[0].rounded[index] / 10).toFixed(1)}%`;
                appendVisualBar(first, results[0].rounded[index] / 1000, "visual-a");
                const second = document.createElement("td");
                second.textContent = `${(results[1].rounded[index] / 10).toFixed(1)}%`;
                appendVisualBar(second, results[1].rounded[index] / 1000, "visual-b");
                const difference = differences[index];
                const change = document.createElement("td");
                change.textContent = `${difference > 0 ? "+" : ""}${(difference / 10).toFixed(1)} pp`;
                appendDifferenceBar(change, difference, differenceScale);
                row.append(label, first, second, change);
                compareBands.append(row);
            });
            renderFeatures(compareFeatures, results);
            const ranges = intervals.map((interval, index) => {
                const start = Number((interval.first / channel.rate).toFixed(6));
                const end = Number(((interval.first + results[index].coveredSamples) / channel.rate).toFixed(6));
                const count = results[index].segments;
                return `${index === 0 ? "A" : "B"}: ${start}–${end} s (${count} ${count === 1 ? "window" : "windows"})`;
            });
            compareSummary.textContent = `${channel.label} · ${Number(channel.rate.toPrecision(6))} Hz · ${ranges.join(" · ")}. Times rounded to samples; only complete four-second Welch windows are included.`;
            compareOutput.hidden = false;
            compareStatus.textContent = "Comparison complete.";
        } catch (error) {
            if (run !== comparisonRun) return;
            compareStatus.classList.add("error");
            compareStatus.textContent = `Unable to compare: ${error.message}`;
        } finally {
            if (run === comparisonRun) compareButton.disabled = false;
        }
    });

    async function groupIntervals(keepOutput = false) {
        resetClustering(false, keepOutput);
        const run = clusterRun;
        try {
            if (!recording || recording.sampleOnly) throw new Error("Enter a known sampling rate before grouping intervals.");
            if (analysisChannel.value === "") throw new Error("Select a raw EEG channel or sample channel to group.");
            if (!analysisConfirm.checked) throw new Error("Confirm the selected channel contains uniformly sampled raw EEG or the synthetic tutorial sample and the rate is correct.");
            const channel = recording.channels[Number(analysisChannel.value)];
            if (!channel) throw new Error("Select a valid EEG channel.");
            if (!Number.isFinite(channel.rate) || channel.rate <= 90 || channel.rate > 4096) {
                throw new Error("The channel sampling rate must be greater than 90 and at most 4096 Hz.");
            }
            const duration = number(clusterDuration.value, "interval duration");
            if (duration < 4) throw new Error("Interval duration must be at least 4 seconds.");
            const size = Math.max(Math.ceil(channel.rate * 4), Math.round(channel.rate * duration));
            const count = Math.floor(channel.values.length / size);
            if (count < 4) {
                const maxDuration = Math.floor(channel.values.length / 4) / channel.rate;
                if (maxDuration < 4) throw new Error("At least four complete intervals of 4 seconds are required; use a longer recording.");
                throw new Error(`At least four complete intervals are required; choose a duration no longer than approximately ${Number(maxDuration.toFixed(6))} seconds.`);
            }
            if (count > 1000) {
                const minDuration = (Math.floor(channel.values.length / 1001) + 1) / channel.rate;
                throw new Error(`This recording has more than 1,000 intervals; increase the duration to at least approximately ${Number(minDuration.toFixed(6))} seconds.`);
            }
            clusterButton.disabled = true;
            clusterStatus.textContent = clusterOutput.hidden
                ? "Grouping locally..." : "Grouping locally... Previous results use the earlier duration.";
            const shares = [];
            for (let i = 0; i < count; i += 1) {
                let result;
                try {
                    result = await bandPower({ rate: channel.rate, values: channel.values.subarray(i * size, (i + 1) * size) }, () => run !== clusterRun);
                } catch (error) {
                    throw new Error(`Interval ${i + 1}: ${error.message}`);
                }
                if (run !== clusterRun || !result) return;
                shares.push(result.shares);
                if (i % 4 === 3) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                    if (run !== clusterRun) return;
                }
            }
            const assignments = clusterCompositions(shares);
            const counts = [0, 0];
            const sums = [Array(5).fill(0), Array(5).fill(0)];
            const strip = document.createDocumentFragment();
            clusterIntervals.replaceChildren();
            assignments.forEach((group, i) => {
                counts[group] += 1;
                shares[i].forEach((value, band) => { sums[group][band] += value; });
                const row = document.createElement("tr");
                const start = Number((i * size / channel.rate).toFixed(6));
                const end = Number(((i + 1) * size / channel.rate).toFixed(6));
                [start, end, `Group ${group + 1}`]
                    .forEach(value => {
                        const cell = document.createElement("td");
                        cell.textContent = value;
                        row.append(cell);
                    });
                clusterIntervals.append(row);
                const segment = document.createElement("span");
                segment.className = group === 0 ? "group-one" : "group-two";
                segment.title = `${start}–${end} s: Group ${group + 1}`;
                strip.append(segment);
            });
            clusterStrip.replaceChildren(strip);
            clusterStripEnd.textContent = `${Number((count * size / channel.rate).toFixed(6))} s`;
            const percentagesByBand = frequencyBands.map((_, band) =>
                sums.map((sum, group) => (100 * sum[band] / counts[group]).toFixed(1)));
            const differences = percentagesByBand.map(percentages =>
                Math.round(Number(percentages[1]) * 10) - Math.round(Number(percentages[0]) * 10));
            const differenceScale = Math.max(...differences.map(Math.abs));
            showDifferenceScale(clusterDifferenceScale, differenceScale);
            clusterBands.replaceChildren();
            frequencyBands.forEach(([name], band) => {
                const row = document.createElement("tr");
                const label = document.createElement("th");
                label.scope = "row";
                label.textContent = name;
                row.append(label);
                const percentages = percentagesByBand[band];
                percentages.forEach((percentage, group) => {
                    const cell = document.createElement("td");
                    cell.textContent = `${percentage}%`;
                    appendVisualBar(cell, Number(percentage) / 100, group === 0 ? "group-one" : "group-two");
                    row.append(cell);
                });
                const difference = differences[band];
                const change = document.createElement("td");
                change.textContent = `${difference > 0 ? "+" : ""}${(difference / 10).toFixed(1)} pp`;
                appendDifferenceBar(change, difference, differenceScale);
                row.append(change);
                clusterBands.append(row);
            });
            const smallShares = shares.flat().filter(share => share < 0.000001).length;
            const remainder = Number(((channel.values.length - count * size) / channel.rate).toFixed(6));
            const actualDuration = Number((size / channel.rate).toFixed(6));
            clusterSummary.textContent = `${channel.label} · ${Number(channel.rate.toPrecision(6))} Hz · ${count} intervals of ${actualDuration} s after sample rounding: group 1 has ${counts[0]}, group 2 has ${counts[1]}. ${remainder} s at the end omitted. ${smallShares} band shares were below the offset.`;
            clusterOutput.hidden = false;
            clusterStatus.textContent = "Grouping complete.";
        } catch (error) {
            if (run !== clusterRun) return;
            clusterOutput.hidden = true;
            clusterStatus.classList.add("error");
            clusterStatus.textContent = `Unable to group intervals: ${error.message}`;
        } finally {
            if (run === clusterRun) clusterButton.disabled = false;
        }
    }
    clusterButton.addEventListener("click", () => groupIntervals());

    playButton.addEventListener("click", () => {
        if (!recording) return;
        if (playing) {
            pause();
        } else {
            alignChannels();
            if (position >= recording.duration) position = 0;
            playing = true;
            previousFrame = 0;
            playButton.textContent = "Pause";
            frameId = requestAnimationFrame(frame);
        }
    });
    positionInput.addEventListener("input", () => {
        position = Number(positionInput.value);
        alignChannels();
        previousFrame = 0;
        draw();
    });
    window.addEventListener("resize", draw);
})();

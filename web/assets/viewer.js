(() => {
    "use strict";

    const fileInput = document.querySelector("#recording-file");
    const chooseButton = document.querySelector("#choose-recording");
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
    const maxValues = 16000000;
    const maxChannels = 64;
    const windowSeconds = 5;
    let recording = null;
    let position = 0;
    let playing = false;
    let previousFrame = 0;
    let lastDraw = 0;
    let frameId = 0;
    let loadId = 0;
    let selectedFile = null;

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

    function draw() {
        if (!recording) return;
        const windowSize = recording.sampleOnly ? 256 : windowSeconds;
        const start = Math.min(Math.max(0, position - windowSize / 2), Math.max(0, recording.duration - windowSize));
        const end = Math.min(recording.duration, start + windowSize);
        const span = end - start;
        const positionText = recording.sampleOnly
            ? `Sample ${Math.floor(position) + 1} of ${recording.duration}`
            : `${formatTime(position)} / ${formatTime(recording.duration)}`;
        timeOutput.textContent = positionText;
        windowOutput.textContent = recording.sampleOnly
            ? `Visible window: samples ${Math.floor(start) + 1}–${Math.ceil(end)} · Pink line: selected sample`
            : `Visible window: ${formatTime(start)} to ${formatTime(end)} · Pink line: playback position`;
        positionInput.value = String(position);
        positionInput.setAttribute("aria-valuetext", positionText);
        recording.channels.forEach(channel => {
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

    async function loadRecording(file) {
        const currentLoad = ++loadId;
        pause();
        recording = null;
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
            recording.channels.forEach(channel => {
                const row = document.createElement("div");
                row.className = "viewer-channel";
                const info = document.createElement("div");
                info.className = "viewer-channel-info";
                const label = document.createElement("strong");
                label.textContent = channel.label;
                const rateLabel = document.createElement("div");
                rateLabel.textContent = recording.sampleOnly ? "Sample order" : `${Number(channel.rate.toPrecision(6))} Hz`;
                channel.scaleLabel = document.createElement("div");
                channel.canvas = document.createElement("canvas");
                channel.canvas.setAttribute("aria-label", `${channel.label} recorded signal`);
                info.append(label, rateLabel, channel.scaleLabel);
                row.append(info, channel.canvas);
                channelContainer.append(row);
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
        document.querySelector("#recording-viewer").scrollIntoView({ block: "start" });
        loadRecording(selectedFile);
    });
    rateInput.addEventListener("change", () => {
        if (selectedFile && selectedFile.name.toLowerCase().endsWith(".csv")) loadRecording(selectedFile);
    });

    playButton.addEventListener("click", () => {
        if (!recording) return;
        if (playing) {
            pause();
        } else {
            if (position >= recording.duration) position = 0;
            playing = true;
            previousFrame = 0;
            playButton.textContent = "Pause";
            frameId = requestAnimationFrame(frame);
        }
    });
    positionInput.addEventListener("input", () => {
        position = Number(positionInput.value);
        previousFrame = 0;
        draw();
    });
    window.addEventListener("resize", draw);
})();

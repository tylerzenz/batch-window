# Azure code workload excerpt

Source · Microsoft Azure, [Azure LLM inference trace 2024](https://github.com/Azure/AzurePublicDataset/blob/master/AzureLLMInferenceDataset2024.md), [code workload CSV](https://github.com/Azure/AzurePublicDataset/releases/download/dataset-llm-2024/AzureLLMInferenceTrace_code_1week.csv). [Source license](https://github.com/Azure/AzurePublicDataset/blob/master/LICENSE) · [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Requested citation · Jovan Stojkovic, Chaojie Zhang, Íñigo Goiri, Josep Torrellas and Esha Choukse. [DynamoLLM, Designing LLM Inference Clusters for Performance and Energy Efficiency](https://arxiv.org/abs/2408.00741), HPCA 2025.

Accessed December 15, 2026. The bundled rows contain invocation timestamps, context token counts and generated token counts. No prompts, IDs, assigned machines, original output limits or device service measurements are included. The source does not endorse this analysis.

## Sampling and changes

I read only byte offsets 0–65,535 of the public code CSV (SHA-256 `b25b9150504e8a7006c9194dbbef7bdd823683f868758574bde777f8ae4bb412`). I kept the first twelve complete groups of 128 requests in file order. The first group was analyzed before extending the descriptive replay to the other eleven. Adjacent windows are dependent. This short prefix is an example for model testing, with no claim of representativeness.

- `azure-code-128.csv` holds data rows 1–128, SHA-256 `6b00a63c78624e7ee9e8ae1187d301c0f3854f10f4c9f643723ae05c295ecf51`.
- `azure-code-next-1408.csv` holds data rows 129–1536, SHA-256 `68dd9ac842a3058a75c18cc0b093dcccdd484e5f8f084c16194d7e58202136c4`.

Both preserve the header. Line endings use LF. No token counts were clipped or omitted within those rows. At replay time, timestamps are shifted to start at zero. The joined run preserves the gaps at every window boundary. The first timestamp was 2024-05-10 00:00:00.009930 UTC and the last was 00:00:59.903997 UTC.

## Importing another short trace

In Token lab select **Import CSV**. Use an unquoted comma-separated file with the original three-column header and UTC timestamps (Z or +00:00, up to six fractional digits), or use this equivalent relative-time format.

```csv
ArrivalUs,ContextTokens,GeneratedTokens
0,200,28
7405,850,34
12000,64,5
```

Use 1–128 rows in arrival order within one hour. Inputs 1–8,192 per request, outputs 1–2,048. Group limits are 524,288 inputs, 32,768 outputs and 64 KiB. The online model always reserves a fixed 2,048-token output cap, independent of each realized length. The loader rejects invalid rows and keeps the last valid run. The example and local imports use `src/tokens.mjs`. Drift uses a separate model with much smaller jobs and its own objectives.

CSV imports are read in the browser. They are not stored, transferred, added to the research results or reused in a later tab. The larger public example is packaged separately from user imports.

Reproduce the public sample with `sh lab.sh drift`. See the [first-window results](../results/trace/azure.json) and [window comparison](../results/trace/windows.json).

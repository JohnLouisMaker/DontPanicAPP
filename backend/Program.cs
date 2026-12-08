using System.Text.Json;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
});

var app = builder.Build();

var recordsPath = Path.Combine(app.Environment.ContentRootPath, "records.json");
var recordsLock = new object();

static List<Record> LoadRecords(string path)
{
    if (!File.Exists(path)) return new List<Record>();
    try
    {
        var json = File.ReadAllText(path);
        return JsonSerializer.Deserialize<List<Record>>(json) ?? new List<Record>();
    }
    catch
    {
        return new List<Record>();
    }
}

static void SaveRecords(string path, List<Record> records)
{
    var json = JsonSerializer.Serialize(records, new JsonSerializerOptions { WriteIndented = true });
    File.WriteAllText(path, json);
}

// GET /api/records — os 10 melhores recordes, do maior para o menor.
app.MapGet("/api/records", () =>
{
    lock (recordsLock)
    {
        var top = LoadRecords(recordsPath)
            .OrderByDescending(r => r.Score)
            .Take(10)
            .ToList();
        return Results.Ok(top);
    }
});

// POST /api/records — salva um novo recorde { name, score, lines, level }.
app.MapPost("/api/records", (RecordInput input) =>
{
    if (input is null
        || string.IsNullOrWhiteSpace(input.Name)
        || input.Score < 0
        || input.Lines < 0
        || input.Level < 1)
    {
        return Results.BadRequest(new { error = "Dados inválidos. Envie name, score, lines e level." });
    }

    var name = input.Name.Trim();
    if (name.Length > 20) name = name[..20];

    var record = new Record(
        Guid.NewGuid().ToString("N")[..8],
        name,
        input.Score,
        input.Lines,
        input.Level,
        DateTime.UtcNow);

    lock (recordsLock)
    {
        var records = LoadRecords(recordsPath);
        records.Add(record);
        SaveRecords(recordsPath, records);
    }

    return Results.Created($"/api/records/{record.Id}", record);
});

// Serve o build do frontend (backend/wwwroot) como arquivos estáticos.
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Run();

record Record(string Id, string Name, int Score, int Lines, int Level, DateTime CreatedAt);
record RecordInput(string Name, int Score, int Lines, int Level);

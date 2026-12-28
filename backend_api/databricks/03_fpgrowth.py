from pyspark.sql.functions import col, collect_set, size
from pyspark.ml.fpm import FPGrowth

INPUT_PATH = "/Volumes/workspace/default/my_dataset/prepared_data"
OUTPUT_PATH = "/Volumes/workspace/default/my_dataset/fpgrowth_results"
df = spark.read.parquet(INPUT_PATH)

transactions = (df.filter((col("Quantity") > 0) & (col("Price") > 0) & col("StockCode").isNotNull())
    .groupBy("Invoice").agg(collect_set("StockCode").alias("items"))
    .filter(size("items") >= 2))
model = FPGrowth(itemsCol="items", minSupport=0.01, minConfidence=0.3).fit(transactions)
rules = model.associationRules
rules.write.mode("overwrite").parquet(OUTPUT_PATH)
display(rules.orderBy(col("confidence").desc()).limit(10))

from pyspark.sql.functions import col, countDistinct, sum, avg
from pyspark.ml.feature import VectorAssembler, StandardScaler
from pyspark.ml.clustering import KMeans

INPUT_PATH = "/Volumes/workspace/default/my_dataset/prepared_data"
OUTPUT_PATH = "/Volumes/workspace/default/my_dataset/customer_segments"
df = spark.read.parquet(INPUT_PATH)

customers = (df.filter(col("Customer ID").isNotNull() & (col("Quantity") > 0) & (col("Price") > 0))
    .groupBy("Customer ID")
    .agg(countDistinct("Invoice").alias("Total_Invoices"),
         sum("Quantity").alias("Total_Quantity"),
         sum(col("Quantity")*col("Price")).alias("Total_Spending"),
         countDistinct("StockCode").alias("Unique_Products"),
         avg("Price").alias("Average_Price")))
assembler = VectorAssembler(inputCols=["Total_Invoices", "Total_Quantity", "Total_Spending", "Unique_Products", "Average_Price"], outputCol="raw_features")
vector = assembler.transform(customers)
scaler = StandardScaler(inputCol="raw_features", outputCol="features", withStd=True, withMean=True)
scaled = scaler.fit(vector).transform(vector)
model = KMeans(featuresCol="features", predictionCol="prediction", k=3, seed=42).fit(scaled)
segments = model.transform(scaled)
segments.write.mode("overwrite").parquet(OUTPUT_PATH)
display(segments.limit(10))

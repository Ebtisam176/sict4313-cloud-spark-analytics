from pyspark.sql.functions import col, when, hour, month, dayofweek, vector_to_array
from pyspark.ml import Pipeline
from pyspark.ml.feature import StringIndexer, OneHotEncoder, VectorAssembler
from pyspark.ml.classification import LogisticRegression

INPUT_PATH = "/Volumes/workspace/default/my_dataset/prepared_data"
OUTPUT_PATH = "/Volumes/workspace/default/my_dataset/classification_predictions"

df = spark.read.parquet(INPUT_PATH)
data = (df.withColumn("Is_Return", when(col("Quantity") < 0, 1).otherwise(0))
    .withColumn("Invoice_Hour", hour("InvoiceDate"))
    .withColumn("Invoice_Month", month("InvoiceDate"))
    .withColumn("Invoice_Day", dayofweek("InvoiceDate"))
    .select("StockCode", "Country", "Price", "Invoice_Hour", "Invoice_Month", "Invoice_Day", "Is_Return"))

train_raw, test_raw = data.randomSplit([0.8, 0.2], seed=42)
pipeline = Pipeline(stages=[
    StringIndexer(inputCol="StockCode", outputCol="StockCode_Index", handleInvalid="keep"),
    StringIndexer(inputCol="Country", outputCol="Country_Index", handleInvalid="keep"),
    OneHotEncoder(inputCols=["StockCode_Index", "Country_Index"], outputCols=["StockCode_OHE", "Country_OHE"]),
    VectorAssembler(inputCols=["StockCode_OHE", "Country_OHE", "Price", "Invoice_Hour", "Invoice_Month", "Invoice_Day"], outputCol="features")
])
feature_model = pipeline.fit(train_raw)
train_data, test_data = feature_model.transform(train_raw), feature_model.transform(test_raw)

counts = {r["Is_Return"]: r["count"] for r in train_data.groupBy("Is_Return").count().collect()}
total = sum(counts.values())
weighted = train_data.withColumn("classWeight", when(col("Is_Return") == 1, total/(2.0*counts[1])).otherwise(total/(2.0*counts[0])))
lr = LogisticRegression(featuresCol="features", labelCol="Is_Return", weightCol="classWeight", maxIter=30)
model = lr.fit(weighted)
pred = model.transform(test_data)
result = (pred.withColumn("return_probability", vector_to_array("probability")[1])
    .withColumn("final_prediction", when(col("return_probability") >= 0.8, 1).otherwise(0))
    .select("Is_Return", "final_prediction", "return_probability"))
result.write.mode("overwrite").parquet(OUTPUT_PATH)
display(result.limit(10))

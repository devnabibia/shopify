import { ErrorBoundary } from "../error/index.js";
import Transaction from "../models/transaction.js";
import Product from "../models/product.js";

export const getOrders = async (req, res, next) => {
  const { userId } = req.params;
  try {
    if (!req.user?.userId || req.user.userId !== userId) {
      return res.status(403).json({ success: false, message: "You can only view your own orders." });
    }

    const orders = await Transaction.find({
      userId: req.user.userId,
      status: "SUCCESSFUL",
    }).sort({ createdAt: -1 });

    const products = orders.flatMap((order) =>
      (order.products || []).map((product) => ({
        ...(product.toObject ? product.toObject() : product),
        transactionDate: order.transactionDate,
        transactionId: order._id,
      }))
    );

    const productIds = [...new Set(products.map((product) => product._id))];
    const productsWithDetails = await Product.find(
      { _id: { $in: productIds } },
      { name: 1, price: 1, image: 1 }
    ).lean();

    const productMap = {};
    productsWithDetails.forEach((product) => {
      productMap[product._id.toString()] = product;
    });

    const allProducts = products.map((product) => ({
      ...product,
      image: productMap[product._id.toString()]?.image || null,
    }));

    return res.status(200).json({
      status: true,
      message: "Orders fetched successfully",
      data: allProducts,
    });
  } catch (error) {
    return next(new ErrorBoundary("Unable to fetch orders", 500));
  }
};

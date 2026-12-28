import { motion } from "framer-motion";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";
import PropTypes from "prop-types";
import { CHART_COLORS, themeColor } from "../../constants/colors";

const COLORS = CHART_COLORS; // Colors for Teachers, Students, Admins

const UserRatioChart = ({ teachers, students, admins }) => {
  // Create data array for the chart
  const userStats = [
    { name: "Teachers", value: teachers || 0 },
    { name: "Students", value: students || 0 },
    { name: "Admins", value: admins || 0 },
  ].filter((entry) => entry.value > 0); // Filter out zero values
  // Compute total users for percentage calculation
  const totalUsers = userStats.reduce((sum, entry) => sum + entry.value, 0);

  return (
    <motion.div
      className="bg-gray-800 bg-opacity-50 backdrop-blur-md shadow-lg rounded-xl p-6 border border-gray-700 lg:col-span-2"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5 }}
    >
      <h2 className="text-xl font-semibold text-gray-100 mb-4">
        User Role Distribution
      </h2>
      <div style={{ width: "100%", height: 300 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={userStats}
              cx="50%"
              cy="50%"
              outerRadius={100}
              fill={CHART_COLORS[0]}
              dataKey="value"
              label={({ name, value }) =>
                `${name} ${
                  totalUsers > 0 ? ((value / totalUsers) * 100).toFixed(0) : 0
                }%`
              }
            >
              {userStats.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={COLORS[index % COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: themeColor("gray-800", 0.95),
                borderColor: themeColor("gray-600"),
              }}
              itemStyle={{ color: themeColor("gray-200") }}
            />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
};

UserRatioChart.propTypes = {
  teachers: PropTypes.number,
  students: PropTypes.number,
  admins: PropTypes.number,
};

export default UserRatioChart;

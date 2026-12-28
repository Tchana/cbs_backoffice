import {
  BarChart2,
  Book,
  BookCopyIcon,
  BookOpen,
  Menu,
  Settings,
  TrendingUp,
  Users,
  UserCircle,
  DoorOpen,
  FileText,
  BookOpenCheck
  ,
  Bell
  ,
  MessageSquare
  ,
  ChevronDown,
  Wallet,
  GraduationCap
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";
import { isAdmin } from "../../lib/auth";
import { GOLD } from "../../constants/colors";
import { getTheme, setTheme } from "../../theme";

const ADMIN_SIDEBAR_ITEMS = [
  { name: "Overview", icon: BarChart2, color: GOLD[400], href: "/overview" },
  { name: "Admin", icon: Users, color: GOLD[400], href: "/admin" },
  { name: "Users", icon: Users, color: GOLD[400], href: "/users" },
  { name: "Students & Fees", icon: GraduationCap, color: GOLD[400], href: "/registrar" },
  { name: "Teachers", icon: Users, color: GOLD[400], href: "/teachers" },
  { name: "Courses", icon: BookCopyIcon, color: GOLD[400], href: "/course" },
  { name: "Lessons", icon: BookOpenCheck, color: GOLD[400], href: "/lessons" },
  { name: "Books", icon: Book, color: GOLD[400], href: "/books" },
  { name: "Blogs", icon: FileText, color: GOLD[400], href: "/blogs" },
  { name: "Announcements", icon: Bell, color: GOLD[400], href: "/announcements" },
  { name: "Forum", icon: MessageSquare, color: GOLD[400], href: "/forum" },
  { name: "Finance", icon: Wallet, color: GOLD[400], href: "/finance" },
  {
    name: "Account Info",
    icon: UserCircle,
    color: GOLD[400],
    href: "/account-info",
  },
];

const TEACHER_SIDEBAR_ITEMS = [
  { name: "Users", icon: Users, color: GOLD[400], href: "/users" },
  { name: "Attendance", icon: GraduationCap, color: GOLD[400], href: "/registrar" },
  { name: "Teachers", icon: Users, color: GOLD[400], href: "/teachers" },
  { name: "Courses", icon: BookCopyIcon, color: GOLD[400], href: "/course" },
  { name: "Lessons", icon: BookOpenCheck, color: GOLD[400], href: "/lessons" },
  { name: "Books", icon: Book, color: GOLD[400], href: "/books" },
  { name: "Blogs", icon: FileText, color: GOLD[400], href: "/blogs" },
  { name: "Announcements", icon: Bell, color: GOLD[400], href: "/announcements" },
  { name: "Forum", icon: MessageSquare, color: GOLD[400], href: "/forum" },
  {
    name: "Account Info",
    icon: UserCircle,
    color: GOLD[400],
    href: "/account-info",
  },
];

const Sidebar = () => {
  const sidebarItems = isAdmin() ? ADMIN_SIDEBAR_ITEMS : TEACHER_SIDEBAR_ITEMS;
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isScrolling, setIsScrolling] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const navRef = useRef(null);
  const scrollTimeoutRef = useRef(null);

  const updateScrollIndicator = () => {
    const navEl = navRef.current;
    if (!navEl) return;
    const hasMoreBelow =
      navEl.scrollTop + navEl.clientHeight < navEl.scrollHeight - 2;
    setCanScrollDown(hasMoreBelow);
  };

  useEffect(() => {
    updateScrollIndicator();
    const onResize = () => updateScrollIndicator();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isSidebarOpen]);

  const handleLogout = () => {
    const theme = getTheme();
    localStorage.clear();
    setTheme(theme);
    window.location.reload();
  };

  const handleNavScroll = () => {
    updateScrollIndicator();
    setIsScrolling(true);
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      setIsScrolling(false);
    }, 700);
  };

  return (
    <motion.div
      className={`relative z-10 transition-all duration-300 ease-in-out flex-shrink-0 ${
        isSidebarOpen ? "w-64" : "w-20"
      }`}
      animate={{ width: isSidebarOpen ? 256 : 80 }}
    >
      <div className="theme-dark text-gray-100 h-screen bg-primary-500 bg-opacity-50 light:bg-opacity-100 backdrop-blur-md p-4 flex flex-col border-r border-primary-900 overflow-hidden">
        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="p-2 rounded-full hover:bg-gray-700 transition-colors max-w-fit"
        >
          <Menu size={24} />
        </motion.button>

        <Link to="/overview" className="mt-4 flex justify-center">
          <img
            src={isSidebarOpen ? "/cbs-logo.png" : "/cbs-emblem.png"}
            alt="Center for Biblical Studies"
            className={isSidebarOpen ? "w-40" : "w-12"}
          />
        </Link>

        <div className="mt-8 flex-grow min-h-0 relative">
          <nav
            ref={navRef}
            onScroll={handleNavScroll}
            className={`h-full -mr-4 pr-4 overflow-y-auto scrollbar-auto-hide ${
              isScrolling ? "scrollbar-visible" : ""
            }`}
          >
            {sidebarItems.map((item) => (
              <Link key={item.href} to={item.href}>
                <motion.div className="flex items-center p-4 text-sm font-medium rounded-lg hover:bg-gray-700 transition-colors mb-2">
                  <item.icon
                    size={20}
                    style={{ color: item.color, minWidth: "20px" }}
                  />
                  <AnimatePresence>
                    {isSidebarOpen && (
                      <motion.span
                        className="ml-4 whitespace-nowrap"
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.2, delay: 0.3 }}
                      >
                        {item.name}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.div>
              </Link>
            ))}
          </nav>
          {canScrollDown && (
            <div className="pointer-events-none absolute bottom-0 right-0 left-0 h-10 bg-gradient-to-t from-gray-900/60 to-transparent flex items-end justify-center pb-1">
              <ChevronDown size={14} className="text-gray-400 animate-bounce" />
            </div>
          )}
        </div>
        {/* Logout Button */}
        <div className="p-4">
          <motion.div
            className="flex items-center p-4 text-sm font-medium rounded-lg hover:bg-gray-700 transition-colors mb-2 cursor-pointer"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handleLogout}
          >
            <DoorOpen size={20} style={{ color: '#EF4444', minWidth: '20px' }} />
            <AnimatePresence>
              {isSidebarOpen && (
                <motion.span
                  className="ml-4 whitespace-nowrap"
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.2, delay: 0.3 }}
                >
                  Logout
                </motion.span>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
};
export default Sidebar;

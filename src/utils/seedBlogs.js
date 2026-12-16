const { BlogPost } = require("../models/BlogPost");
const cloudinaryManifest = require("../data/cloudinaryManifest.json");

const INITIAL_BLOG_POSTS = [
  {
    slug: "how-to-design-a-low-maintenance-garden-in-jaipur",
    title: "How to Design a Low-Maintenance Garden in Jaipur",
    category: "Landscape Ideas",
    topicId: "landscape-ideas",
    summary:
      "A practical guide to creating a beautiful, green and easy-to-maintain garden that suits Jaipur's climate.",
    body: [
      "Designing an outdoor garden in Jaipur starts with working alongside the local semi-arid climate rather than fighting it. Choosing heat-hardy perennials, drought-tolerant groundcovers and climate-adapted shade trees cuts water consumption while preserving year-round visual greenery.",
      "Smart hardscaping—like clean stepping-stone walkways, shaded timber pergolas and mulched planting borders—dramatically limits weeding and soil evaporation. Pairing manicured lawn pockets with drip-irrigated perimeter beds keeps upkeep quick and predictable across summer peaks.",
      "Finally, scheduling seasonal pruning before the monsoon and automating early-morning watering schedules keeps roots cool and foliage vibrant with minimal daily effort.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356191/malibaba/images/services/garden-installation/hero-garden.jpg",
    alt: "Sunlit low-maintenance Jaipur lawn garden with curved stone pathway and flowering borders",
    readTime: "6 min read",
    publishedAtLabel: "Dec 04, 2026",
    featured: true,
    isPopular: true,
    status: "published",
    readCount: 0,
  },
  {
    slug: "monsoon-plant-care-guide-keep-your-garden-healthy-green",
    title: "Monsoon Plant Care Guide: Keep Your Garden Healthy & Green",
    category: "Plant Care",
    topicId: "plant-care",
    summary:
      "Essential drainage, soil aeration and natural neem-care habits to keep roots thriving during rainy spells.",
    body: [
      "Monsoon showers trigger rapid fresh leaf growth, yet excess standing moisture can starve container and bed roots of oxygen.",
      "Elevate terracotta pots slightly for brisk drainage, loosen compacted topsoil around shrubs, and apply gentle organic fungicidal prevention after heavy rain.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356181/malibaba/images/extracted/service-plant-supply.jpg",
    alt: "Lush green potted indoor and outdoor monsoon foliage",
    readTime: "5 min read",
    publishedAtLabel: "Dec 01, 2026",
    featured: false,
    isPopular: false,
    status: "published",
    readCount: 0,
  },
  {
    slug: "how-to-keep-your-garden-lush-beautiful-all-year-round",
    title: "How to Keep Your Garden Lush & Beautiful All Year Round",
    category: "Garden Maintenance",
    topicId: "maintenance",
    summary:
      "A consistent seasonal calendar covering mowing heights, timely hedge shaping and balanced soil feeding.",
    body: [
      "Year-round lawn resilience relies on proper cutting height—never scalping turf in intense summer sun—and regular edge defining along stone pathways.",
      "Pairing scheduled organic compost top-dressing with deep, less frequent watering encourages deep root systems that stay vivid between seasons.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356190/malibaba/images/services/garden-maintenance/card-lawn-care.jpg",
    alt: "Trimmed boxwood hedges along a bright sunlit manicured lawn path",
    readTime: "6 min read",
    publishedAtLabel: "Nov 28, 2026",
    featured: false,
    isPopular: false,
    status: "published",
    readCount: 0,
  },
  {
    slug: "top-trees-for-villas-societies-and-commercial-projects",
    title: "Top Trees for Villas, Societies and Commercial Projects",
    category: "Plant Guide",
    topicId: "builders",
    summary:
      "Comparing canopy spread, root behaviour and heat tolerance across Jaipur's most dependable avenue and shade trees.",
    body: [
      "Large villas and residential societies benefit enormously from native and semi-arid canopy trees such as Neem, Amaltas, Ashok and Plumeria.",
      "Proper tree-pit preparation and non-invasive root spacing keep pathways, boundary walls and underground utility lines safe for decades.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356183/malibaba/images/plants/avenue-tree.jpg",
    alt: "Flowering yellow avenue tree canopy over green landscape gardens",
    readTime: "6 min read",
    publishedAtLabel: "Nov 25, 2026",
    featured: false,
    isPopular: false,
    status: "published",
    readCount: 0,
  },
  {
    slug: "top-10-indoor-plants-for-homes-in-rajasthan",
    title: "Top 10 Indoor Plants for Homes in Rajasthan",
    category: "Plant Care",
    topicId: "plant-care",
    summary:
      "Hand-picked indoor plant recommendations suited for warm daylight rooms and air-conditioned interiors.",
    body: [
      "Choosing climate-suitable indoor foliage like Snake Plant, Areca Palm, Money Plant, and Peace Lily brings greenery inside with minimal fuss.",
      "Group potted plants away from direct AC blasts and water only once the top two inches of potting mix feel dry.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356176/malibaba/images/extracted/cta-plants.png",
    alt: "Healthy green Snake Plant leaves in terracotta nursery pots",
    readTime: "5 min read",
    publishedAtLabel: "Dec 02, 2026",
    featured: false,
    isPopular: true,
    status: "published",
    readCount: 0,
  },
  {
    slug: "drip-vs-sprinkler-irrigation-which-is-better-for-your-garden",
    title: "Drip vs Sprinkler Irrigation - Which is Better for Your Garden?",
    category: "Irrigation",
    topicId: "irrigation",
    summary:
      "How to pair root-zone drip emitters for hedges and planters with pop-up sprinklers for broad lawns.",
    body: [
      "Sprinkler zones work best across even stretches of manicured turf, delivering uniform surface hydration early in the morning.",
      "Concealed drip lines save water along hedges, kitchen gardens, and potted balcony borders without wetting walkways or foliage unnecessarily.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356182/malibaba/images/extracted/service-irrigation-systems.jpg",
    alt: "Automated lawn sprinkler spraying fine mist across green lawn",
    readTime: "6 min read",
    publishedAtLabel: "Nov 22, 2026",
    featured: false,
    isPopular: true,
    status: "published",
    readCount: 0,
  },
  {
    slug: "best-flowering-plants-for-a-colorful-garden-all-year-round",
    title: "Best Flowering Plants for a Colorful Garden All Year Round",
    category: "Seasonal Guides",
    topicId: "seasonal",
    summary:
      "Layer bougainvillea, plumeria, hibiscus, and seasonal marigolds so your garden keeps blooming across Jaipur seasons.",
    body: [
      "Combining heat-loving shrubs like Bougainvillea and Tecoma with winter annuals guarantees non-stop petal colour without replanting the entire yard each quarter.",
      "Mulched beds lock in soil moisture around flowering roots through peak May afternoons.",
    ],
    image: "https://res.cloudinary.com/uzcr8fc0/image/upload/v1797356183/malibaba/images/plants/bougainvillea.jpg",
    alt: "Bright magenta flowering Bougainvillea pergola cluster",
    readTime: "4 min read",
    publishedAtLabel: "Nov 18, 2026",
    featured: false,
    isPopular: true,
    status: "published",
    readCount: 0,
  },
];

async function seedInitialBlogsIfEmpty() {
  try {
    const existingCount = await BlogPost.countDocuments();
    if (existingCount === 0) {
      await BlogPost.insertMany(INITIAL_BLOG_POSTS);
      console.log(`[seed] Seeded ${INITIAL_BLOG_POSTS.length} initial blog articles`);
      return;
    }

    const legacyPosts = await BlogPost.find({
      image: /^\/(images|loga_malibaba)\//,
    });
    let migrated = 0;
    for (const post of legacyPosts) {
      const nextUrl = cloudinaryManifest[post.image];
      if (nextUrl) {
        post.image = nextUrl;
        await post.save();
        migrated += 1;
      }
    }
    if (migrated > 0) {
      console.log(`[seed] Migrated ${migrated} blog cover image(s) to Cloudinary URLs`);
    }
  } catch (err) {
    console.warn("[seed] Could not seed initial blogs:", err.message);
  }
}

module.exports = { seedInitialBlogsIfEmpty, INITIAL_BLOG_POSTS };
